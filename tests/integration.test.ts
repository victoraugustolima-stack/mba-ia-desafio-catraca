/** Onde as features se encontram: painel, API, check-in e cancelamento no mesmo evento. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { applyGatewayResponse } from '../src/features/purchases/gateway.ts';
import { createEvent, createTestEnv, eventForm, SEED, type Client, type TestEnv } from './helpers.ts';

let env: TestEnv;
let a: Client;
let buyer: Client;
before(async () => {
  env = await createTestEnv({ gatewayDelayScale: 1000 }); // o gateway só responde quando o teste manda
  a = await env.login(SEED.organizerA);
  buyer = await env.login(SEED.participant);
});
after(() => env.close());

const manage = (id: string) => `/organizador/eventos/${id}`;
const CARD = '4000000000000001';

async function api(url: string, payload?: object) {
  const res = await env.app.inject({ method: payload ? 'POST' : 'GET', url: `/api/partner${url}`, headers: { 'x-api-key': env.config.partnerApiKey }, ...(payload && { payload }) });
  return { status: res.statusCode, body: res.json() };
}
const buyByApi = async (eventId: string) =>
  (await api(`/events/${eventId}/purchases`, { buyerEmail: 'p@example.com', cardNumber: CARD })).body as { ticketId: string; code: string };
async function buyByWeb(eventId: string) {
  await buyer.post(`/eventos/${eventId}/comprar`, { cartao: CARD });
  const { rows } = await env.pool.query(`SELECT id, code FROM tickets WHERE event_id = $1 AND channel = 'web' ORDER BY created_at DESC`, [eventId]);
  return { ticketId: rows[0].id as string, code: rows[0].code as string };
}
const approve = (t: { ticketId: string }) => applyGatewayResponse(env.pool, t.ticketId, 'approved');
const decline = (t: { ticketId: string }) => applyGatewayResponse(env.pool, t.ticketId, 'declined');
const checkIn = async (id: string, codigo: string) => /role="status">([^<]+)</.exec((await a.post(`${manage(id)}/checkin`, { codigo })).body)?.[1];

/** [Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados] */
async function panel(id: string) {
  const { body } = await a.get(manage(id));
  const pairs = [...body.matchAll(/<dt>([^<]+)<\/dt><dd>([^<]+)<\/dd>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(pairs.map((p) => p[0]), ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados']);
  return pairs.map((p) => p[1]).join(' | ');
}

test('painel vazio e acompanha a lotação editada (F07-C1, X-17)', async () => {
  const id = await createEvent(a, { lotacao: '10' });
  assert.equal(await panel(id), '0 | 0 | 0 | 10 | R$ 0,00 | 0');
  await a.post(manage(id), eventForm({ lotacao: '20' }));
  assert.equal(await panel(id), '0 | 0 | 0 | 20 | R$ 0,00 | 0');
});

test('vendas dos dois canais, preço de cada compra e recusados fora da conta (F07-C1, F07-C2, F07-C3, X-18, X-19)', async () => {
  const id = await createEvent(a, { lotacao: '10', preco: '100' });
  const [web, partner, refused] = [await buyByWeb(id), await buyByApi(id), await buyByApi(id)];
  assert.equal(await panel(id), '0 | 3 | 0 | 7 | R$ 0,00 | 0');
  await approve(web);
  await approve(partner);
  await decline(refused);
  assert.equal(await panel(id), '2 | 0 | 0 | 8 | R$ 200,00 | 0');
  const atOldPrice = await buyByApi(id);
  await a.post(manage(id), eventForm({ lotacao: '10', preco: '1500' }));
  const atNewPrice = await buyByWeb(id);
  assert.equal(await panel(id), '2 | 2 | 0 | 6 | R$ 200,00 | 0');
  await approve(atOldPrice);
  assert.equal(await panel(id), '3 | 1 | 0 | 6 | R$ 300,00 | 0');
  await approve(atNewPrice);
  assert.equal(await panel(id), '4 | 0 | 0 | 6 | R$ 1.800,00 | 0');
});

test('check-in soma só a entrada liberada, de qualquer canal (X-19, X-20)', async () => {
  const id = await createEvent(a, { lotacao: '5' });
  const [web, partner, refused] = [await buyByWeb(id), await buyByApi(id), await buyByApi(id)];
  await approve(web);
  await approve(partner);
  await decline(refused);
  assert.equal(await checkIn(id, web.code), 'Entrada liberada');
  assert.equal(await checkIn(id, partner.code), 'Entrada liberada');
  assert.equal(await checkIn(id, web.code), 'Ingresso já utilizado');
  assert.equal(await checkIn(id, refused.code), 'Ingresso não confirmado');
  assert.equal(await checkIn(id, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  assert.equal(await panel(id), '2 | 0 | 2 | 3 | R$ 200,00 | 0');
  assert.equal((await api(`/tickets/${partner.ticketId}`)).body.checkedIn, true);
});

test('cancelamento na interface vale em todo lugar, mesmo com entrada feita e gateway atrasado (X-21, X-22)', async () => {
  const id = await createEvent(a, { lotacao: '10', nome: 'Festa cancelada' });
  const [entered, confirmed, pending, lateRefusal] = [await buyByWeb(id), await buyByApi(id), await buyByApi(id), await buyByApi(id)];
  await approve(entered);
  await approve(confirmed);
  assert.equal(await checkIn(id, entered.code), 'Entrada liberada');
  assert.equal((await a.post(`${manage(id)}/cancelar`, { confirmo: 'on' })).status, 303);

  const verify = async () => {
    assert.equal(await panel(id), '0 | 0 | 0 | 0 | R$ 0,00 | 2');
    for (const [ticket, status, checkedIn] of [[entered, 'refunded', true], [confirmed, 'refunded', false], [pending, 'cancelled', false], [lateRefusal, 'cancelled', false]] as const) {
      const { body } = await api(`/tickets/${ticket.ticketId}`);
      assert.deepEqual([body.status, body.checkedIn], [status, checkedIn]);
      assert.equal(await checkIn(id, ticket.code), 'Evento cancelado');
    }
    assert.equal(await checkIn(id, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
    assert.ok(!(await api('/events')).body.some((e: { id: string }) => e.id === id));
    const refused = await api(`/events/${id}/purchases`, { buyerEmail: 'p@example.com', cardNumber: CARD });
    assert.deepEqual([refused.status, refused.body], [404, { error: 'event_not_available' }]);
  };
  await verify();
  assert.equal(await approve(pending), false);
  assert.equal(await decline(lateRefusal), false);
  await verify();
});

test('painel só para o dono (F07-C4, X-16)', async () => {
  const id = await createEvent(a, { nome: 'Números do A' });
  await approve(await buyByApi(id));
  const others = [[await env.login(SEED.organizerB), 404], [buyer, 403], [env.visitor(), 302]] as const;
  for (const [client, status] of others) {
    const res = await client.get(manage(id));
    assert.equal(res.status, status);
    assert.doesNotMatch(res.body, /Números do A|Confirmados|Receita|R\$/);
  }
});
