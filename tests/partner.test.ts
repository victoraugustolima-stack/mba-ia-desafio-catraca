import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { createEvent, createTestEnv, eventForm, SEED, waitFor, type Client, type TestEnv } from './helpers.ts';

const CARD = { ok: '4000000000000001', refused: '4000000000000002', slowOk: '4000000000000003', slowRefused: '4000000000000004' };
const KEY = 'catraca-parceiro-local'; // a chave documentada no README
const valid = { buyerEmail: 'ana@example.com', cardNumber: CARD.ok };

let env: TestEnv;
let a: Client;
let buyer: Client;
before(async () => {
  env = await createTestEnv(); // escala 0,01: rápidos em até 45 ms, lentos em até 400 ms
  a = await env.login(SEED.organizerA);
  buyer = await env.login(SEED.participant);
});
after(() => env.close());

type Options = { key?: string | null; body?: unknown; type?: string };

/** Chamada à API. `body` em texto vai como está; objeto vira JSON. `key: null` omite o cabeçalho. */
async function api(method: 'GET' | 'POST', path: string, { key = KEY, body, type = 'application/json' }: Options = {}) {
  const res = await env.app.inject({
    method,
    url: `/api/partner${path}`,
    headers: { ...(key !== null && { 'x-api-key': key }), ...(body !== undefined && { 'content-type': type }) },
    ...(body !== undefined && { payload: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  assert.match(String(res.headers['content-type']), /^application\/json/);
  return { status: res.statusCode, body: res.json() };
}
const buy = (eventId: string, body: unknown = valid, options: Options = {}) =>
  api('POST', `/events/${eventId}/purchases`, { body, ...options });
const listed = async (eventId: string) => (await api('GET', '/events')).body.find((e: { id: string }) => e.id === eventId);
const ticket = async (id: string) => (await api('GET', `/tickets/${id}`)).body;
const settled = (id: string) => waitFor(async () => (await ticket(id)).status !== 'pending' && ticket(id));
const count = async (eventId: string) =>
  (await env.pool.query('SELECT count(*)::int AS n FROM tickets WHERE event_id = $1', [eventId])).rows[0].n;
const cancel = (eventId: string) => env.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

test('sem chave ou com chave errada, 401 nas três rotas, antes de tudo (F04-C1)', async () => {
  const id = await createEvent(a);
  const unauthorized = { status: 401, body: { error: 'unauthorized' } };
  for (const key of [null, '', 'errada', `${KEY}x`, KEY.toUpperCase()]) {
    assert.deepEqual(await api('GET', '/events', { key }), unauthorized);
    assert.deepEqual(await api('GET', '/tickets/tkt_naoexiste', { key }), unauthorized);
    for (const body of [valid, {}, '{quebrado']) assert.deepEqual(await buy(id, body, { key }), unauthorized);
    assert.deepEqual(await buy('evt_naoexiste', valid, { key }), unauthorized);
  }
  assert.equal(await count(id), 0);
});

test('a chave documentada vale sem configuração extra (X-06)', async () => {
  assert.equal(loadConfig({ DATABASE_URL: 'postgres://x' }).partnerApiKey, KEY);
  const res = await api('GET', '/events');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
});

test('evento publicado na interface aparece com os dados informados; rascunho e cancelado, não (F04-C2, X-07)', async () => {
  const id = await createEvent(a, { nome: 'Sarau & Cia', inicio: '2099-12-05T21:00', lotacao: '2', preco: '100,00' }, { draft: true });
  assert.equal(await listed(id), undefined);
  await a.post(`/organizador/eventos/${id}/publicar`);
  assert.deepEqual(await listed(id), {
    id,
    name: 'Sarau & Cia',
    startsAt: '2099-12-05T21:00:00-03:00',
    priceCents: 10000,
    availableSeats: 2,
  });
  await cancel(id);
  assert.equal(await listed(id), undefined);
});

test('compra responde 202 pendente sem esperar o gateway (F04-C3)', async () => {
  const slow = await createTestEnv({ gatewayDelayScale: 1 });
  try {
    const id = await createEvent(await slow.login(SEED.organizerA));
    const start = performance.now();
    const res = await slow.app.inject({
      method: 'POST',
      url: `/api/partner/events/${id}/purchases`,
      headers: { 'x-api-key': KEY },
      payload: valid,
    });
    assert.ok(performance.now() - start < 1000);
    assert.equal(res.statusCode, 202);
    const { ticketId, code, ...rest } = res.json();
    assert.match(ticketId, /^tkt_/);
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.deepEqual(rest, { status: 'pending' });
  } finally {
    await slow.close();
  }
});

test('corpo inválido é 422 e não cria ingresso (F04-C4)', async () => {
  const id = await createEvent(a);
  const invalid = { status: 422, body: { error: 'invalid_request' } };
  const bodies: unknown[] = [
    '{quebrado', '', 'null', '[]', '"texto"', '1', {},
    { buyerEmail: valid.buyerEmail }, { cardNumber: CARD.ok },
    ...['', 'ana', 'ana@', '@example.com', 'ana@example', 'a na@example.com', 1, null].map((buyerEmail) => ({ ...valid, buyerEmail })),
    ...['', '123', '40000000000000001', '400000000000000a', ` ${CARD.ok}`, `${CARD.ok}\n`, 4000000000000001, null, [CARD.ok]].map((cardNumber) => ({ ...valid, cardNumber })),
  ];
  for (const body of bodies) assert.deepEqual(await buy(id, body), invalid, JSON.stringify(body));
  assert.deepEqual(await api('POST', `/events/${id}/purchases`), invalid, 'sem corpo');
  assert.deepEqual(await buy(id, new URLSearchParams(valid).toString(), { type: 'application/x-www-form-urlencoded' }), invalid);
  assert.deepEqual(await buy(id, JSON.stringify(valid), { type: 'text/plain' }), invalid);
  assert.equal(await count(id), 0);
});

test('erros da compra na ordem 422, 404, 409 (F04-C4)', async () => {
  const draft = await createEvent(a, {}, { draft: true });
  const cancelled = await createEvent(a, { lotacao: '1' });
  await buy(cancelled); // lotado e cancelado: 404 vem antes de 409
  await cancel(cancelled);
  for (const id of [draft, cancelled, 'evt_naoexiste', 'x', '%00', "'%20OR%201=1", 'e'.repeat(500)]) {
    assert.deepEqual(await buy(id, { ...valid, cardNumber: '123' }), { status: 422, body: { error: 'invalid_request' } }, id);
    assert.deepEqual(await buy(id), { status: 404, body: { error: 'event_not_available' } }, id);
  }
  const full = await createEvent(a, { lotacao: '1' });
  assert.equal((await buy(full)).status, 202);
  assert.deepEqual(await buy(full, {}), { status: 422, body: { error: 'invalid_request' } });
  assert.deepEqual(await buy(full), { status: 409, body: { error: 'sold_out' } });
  assert.equal(await count(full), 1);
});

test('consulta traz ingresso de qualquer canal; inexistente é 404 (F04-C5)', async () => {
  const id = await createEvent(a);
  const { ticketId, code } = (await buy(id)).body;
  await buyer.post(`/eventos/${id}/comprar`, { cartao: CARD.ok });
  const { rows } = await env.pool.query(`SELECT id, code FROM tickets WHERE event_id = $1 AND channel = 'web'`, [id]);
  for (const sold of [{ id: ticketId, code }, rows[0]]) {
    assert.deepEqual(await settled(sold.id), { ticketId: sold.id, code: sold.code, eventId: id, status: 'confirmed', checkedIn: false });
  }
  await env.pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [ticketId]);
  assert.equal((await ticket(ticketId)).checkedIn, true);
  for (const unknown of ['tkt_naoexiste', 'x', '%00', id, 't'.repeat(500)]) {
    assert.deepEqual(await api('GET', `/tickets/${unknown}`), { status: 404, body: { error: 'ticket_not_found' } }, unknown);
  }
});

test('30 compras HTTP simultâneas em lotação 5 dão 5 202 e 25 409, em 10 rodadas (F04-C6)', async () => {
  for (let round = 0; round < 10; round++) {
    const id = await createEvent(a, { lotacao: '5' });
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => buy(id, { ...valid, buyerEmail: `carga${i}@example.com` })));
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 202).length, 5, `rodada ${round}: ${statuses}`);
    assert.equal(statuses.filter((s) => s === 409).length, 25, `rodada ${round}: ${statuses}`);
    assert.equal(await count(id), 5);
    assert.equal((await listed(id)).availableSeats, 0);
  }
});

test('vitrine e API disputam as mesmas vagas (X-08)', async () => {
  const id = await createEvent(a, { lotacao: '2' });
  await buyer.post(`/eventos/${id}/comprar`, { cartao: CARD.ok });
  assert.equal((await listed(id)).availableSeats, 1);
  assert.equal((await buy(id)).status, 202);
  assert.equal((await listed(id)).availableSeats, 0);
  assert.match((await buyer.get(`/eventos/${id}`)).body, /Ingressos esgotados/);
  assert.equal((await buyer.post(`/eventos/${id}/comprar`, { cartao: CARD.ok })).status, 409);

  const web = await createEvent(a, { lotacao: '1' });
  await buyer.post(`/eventos/${web}/comprar`, { cartao: CARD.ok });
  assert.deepEqual(await buy(web), { status: 409, body: { error: 'sold_out' } });
});

test('a compra da API recebe a resposta do gateway e a recusa devolve a vaga (X-09)', async () => {
  const id = await createEvent(a, { lotacao: '1' });
  const refused = (await buy(id, { ...valid, cardNumber: CARD.slowRefused })).body.ticketId;
  assert.equal((await ticket(refused)).status, 'pending');
  assert.equal((await listed(id)).availableSeats, 0);
  assert.equal((await settled(refused)).status, 'declined');
  assert.equal((await listed(id)).availableSeats, 1);
  const approved = (await buy(id, { ...valid, cardNumber: CARD.slowOk })).body.ticketId;
  assert.equal((await settled(approved)).status, 'confirmed');
  assert.equal((await listed(id)).availableSeats, 0);
});

test('preço editado vale na listagem e na compra seguinte da API (X-07)', async () => {
  const id = await createEvent(a);
  await buy(id);
  await a.post(`/organizador/eventos/${id}`, eventForm({ preco: '150,50' }));
  assert.equal((await listed(id)).priceCents, 15050);
  await buy(id);
  const { rows } = await env.pool.query('SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at', [id]);
  assert.deepEqual(rows.map((r) => r.price_cents), [10000, 15050]);
});
