import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { applyGatewayResponse, simulateCharge } from '../src/features/purchases/gateway.ts';
import { purchaseTicket } from '../src/features/purchases/purchase.ts';
import { createEvent, createTestEnv, eventForm, SEED, waitFor, type Client, type TestEnv } from './helpers.ts';

const CARD = { ok: '4000000000000001', refused: '4000000000000002', slowOk: '4000000000000003', slowRefused: '4000000000000004' };

let env: TestEnv;
let a: Client;
let buyer: Client;
before(async () => {
  env = await createTestEnv(); // escala 0,01: rápidos em até 45 ms, lentos em até 400 ms
  a = await env.login(SEED.organizerA);
  buyer = await env.login(SEED.participant);
});
after(() => env.close());

const tickets = async (eventId: string) =>
  (await env.pool.query('SELECT * FROM tickets WHERE event_id = $1 ORDER BY created_at', [eventId])).rows;
const settled = (eventId: string, count: number) =>
  waitFor(async () => {
    const rows = await tickets(eventId);
    return rows.length === count && rows.every((t) => t.status !== 'pending') && rows;
  });
const buy = (client: Client, eventId: string, cartao = CARD.ok) => client.post(`/eventos/${eventId}/comprar`, { cartao });

test('tabela do gateway: resultado e faixa de atraso por final do cartão (F03-C3)', () => {
  const expected = [['0001', 'approved', 2, 5], ['0002', 'declined', 2, 5], ['0003', 'approved', 30, 40], ['0004', 'declined', 30, 40], ['9999', 'declined', 2, 5]] as const;
  for (const [suffix, outcome, min, max] of expected) {
    for (let i = 0; i < 500; i++) {
      const charge = simulateCharge(`400000000000${suffix}`);
      assert.equal(charge.outcome, outcome);
      assert.ok(charge.delayMs >= min * 1000 && charge.delayMs + 400 <= max * 1000, `${suffix}: ${charge.delayMs}`);
    }
  }
});

test('conta nova compra, vê pendente e depois confirmado (F03-C1, F03-C2, F03-C7, X-02)', async () => {
  const id = await createEvent(a, { nome: 'Sarau' });
  const ana = env.visitor();
  await ana.post('/cadastro', { nome: 'Ana', email: 'ana@example.com', senha: 'segredo123' });
  const res = await buy(ana, id, CARD.slowOk);
  assert.equal(res.location, '/meus-ingressos');
  const [ticket] = await tickets(id);
  assert.match(ticket.code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.match((await ana.get('/meus-ingressos')).body, new RegExp(`Sarau[\\s\\S]*pendente[\\s\\S]*${ticket.code}`));
  await settled(id, 1);
  assert.match((await ana.get('/meus-ingressos')).body, new RegExp(`Sarau[\\s\\S]*confirmado[\\s\\S]*${ticket.code}`));
  assert.doesNotMatch((await buyer.get('/meus-ingressos')).body, new RegExp(ticket.code));
});

test('visitante vai ao login e organizador não compra (X-02)', async () => {
  const id = await createEvent(a);
  assert.match((await buy(env.visitor(), id)).location!, /^\/entrar/);
  assert.equal((await buy(a, id)).status, 403);
  assert.equal((await tickets(id)).length, 0);
});

test('pendente ocupa a vaga; recusa devolve (F03-C2, F03-C5)', async () => {
  const id = await createEvent(a, { nome: 'Vaga única', lotacao: '1' });
  await buy(buyer, id, CARD.slowRefused);
  for (const url of ['/', `/eventos/${id}`]) assert.match((await buyer.get(url)).body, /Ingressos esgotados/);
  const refused = await buy(buyer, id);
  assert.equal(refused.status, 409);
  assert.match(refused.body, /Ingressos esgotados/);
  const rows = await settled(id, 1);
  assert.equal(rows[0].status, 'declined');
  assert.match((await buyer.get(`/eventos/${id}`)).body, /name="cartao"/);
  assert.equal((await buy(buyer, id)).status, 303);
});

test('cartão sem 16 dígitos não cria ingresso (F03-C4)', async () => {
  const id = await createEvent(a);
  for (const card of ['', '123', '400000000000001', '40000000000000001', '400000000000000a', '４０００００００００００００００１']) {
    assert.equal((await buy(buyer, id, card)).status, 422, card);
  }
  assert.equal((await tickets(id)).length, 0);
});

test('30 compras simultâneas em lotação 5 vendem exatamente 5, em 10 rodadas (F03-C6)', async () => {
  for (let round = 0; round < 10; round++) {
    const eventId = await createEvent(a, { lotacao: '5' });
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        purchaseTicket(env.pool, { eventId, cardNumber: CARD.ok, channel: 'partner', buyerEmail: `c${i}@example.com` }, 1),
      ),
    );
    assert.equal(results.filter((r) => r.ok).length, 5, `rodada ${round}`);
    assert.equal(results.filter((r) => !r.ok && r.reason === 'sold_out').length, 25, `rodada ${round}`);
    assert.equal((await tickets(eventId)).length, 5);
  }
});

test('resposta do gateway só altera ingresso pendente (F03-C8)', async () => {
  const id = await createEvent(a, { lotacao: '5' });
  for (const status of ['cancelled', 'refunded', 'declined', 'confirmed']) {
    await buy(buyer, id, CARD.slowOk);
    const ticket = (await tickets(id)).at(-1);
    await env.pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [ticket.id, status]);
    for (const outcome of ['approved', 'declined'] as const) {
      assert.equal(await applyGatewayResponse(env.pool, ticket.id, outcome), false);
      assert.equal((await tickets(id)).at(-1).status, status);
    }
  }
});

test('compra pendente sobrevive ao reinício do servidor (F03-C9)', async () => {
  const other = await createTestEnv();
  try {
    const id = await createEvent(await other.login(SEED.organizerA));
    await buy(await other.login(SEED.participant), id, CARD.slowOk);
    await other.app.close();
    const status = async () => (await other.pool.query('SELECT status FROM tickets')).rows[0].status;
    await new Promise((resolve) => setTimeout(resolve, 450));
    assert.equal(await status(), 'pending');
    const restarted = await buildApp({ pool: other.pool, config: other.config });
    await restarted.ready();
    await waitFor(async () => (await status()) === 'confirmed');
    await restarted.close();
  } finally {
    await other.close();
  }
});

test('rascunho e cancelado não vendem (X-03)', async () => {
  const draft = await createEvent(a, {}, { draft: true });
  const cancelled = await createEvent(a);
  await env.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);
  for (const id of [draft, cancelled, 'evt_naoexiste']) {
    assert.equal((await buy(buyer, id)).status, 404);
    assert.equal((await tickets(id)).length, 0);
  }
});

test('lotação não desce abaixo das vagas ocupadas, pendentes incluídas (X-04)', async () => {
  const id = await createEvent(a, { lotacao: '3' });
  await buy(buyer, id, CARD.ok);
  await settled(id, 1);
  await buy(buyer, id, CARD.slowOk);
  const edit = (lotacao: string) => a.post(`/organizador/eventos/${id}`, eventForm({ lotacao }));
  const capacity = async () => (await env.pool.query('SELECT capacity FROM events WHERE id = $1', [id])).rows[0].capacity;
  const rejected = await edit('1');
  assert.equal(rejected.status, 422);
  assert.match(rejected.body, /vagas ocupadas \(2\)/);
  assert.equal(await capacity(), 3);
  assert.equal((await edit('2')).status, 303);
  assert.equal((await edit('4')).status, 303);
  assert.equal(await capacity(), 4);
});

test('mudança de preço vale só para compras posteriores (X-05)', async () => {
  const id = await createEvent(a);
  await buy(buyer, id);
  await a.post(`/organizador/eventos/${id}`, eventForm({ preco: '150,00' }));
  await buy(buyer, id);
  assert.deepEqual((await tickets(id)).map((t) => t.price_cents), [10000, 15000]);
});
