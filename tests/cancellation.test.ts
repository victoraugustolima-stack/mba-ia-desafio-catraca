import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cancelEvent } from '../src/features/cancellation/cancel.ts';
import { createEvent, createTestEnv, eventForm, SEED, type Client, type TestEnv } from './helpers.ts';

const CARD = { ok: '4000000000000001' };

let env: TestEnv;
let a: Client;
let b: Client;
let buyer: Client;
before(async () => {
  env = await createTestEnv();
  a = await env.login(SEED.organizerA);
  b = await env.login(SEED.organizerB);
  buyer = await env.login(SEED.participant);
});
after(() => env.close());

const row = async (id: string) => (await env.pool.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const tickets = async (eventId: string) =>
  (await env.pool.query('SELECT * FROM tickets WHERE event_id = $1 ORDER BY created_at', [eventId])).rows;
const manage = (id: string) => `/organizador/eventos/${id}`;
const cancel = (client: Client, id: string) => client.post(`${manage(id)}/cancelar`, { confirmo: 'on' });
const buy = (client: Client, eventId: string, cartao: string) => client.post(`/eventos/${eventId}/comprar`, { cartao });

/** Um ingresso em cada status, gravado direto; o confirmado que entrou vem por último. */
async function insertTickets(eventId: string) {
  const all = [['pending', false], ['confirmed', false], ['declined', false], ['cancelled', false], ['refunded', false], ['confirmed', true]] as const;
  for (const [i, [status, entered]] of all.entries()) {
    await env.pool.query(
      `INSERT INTO tickets (id, event_id, code, status, channel, buyer_email, price_cents, checked_in_at)
       VALUES ($1, $2, $1, $3, 'partner', 'x@example.com', 10000, $4)`,
      [`${eventId}-${i}`, eventId, status, entered ? new Date() : null],
    );
  }
}

test('cancelar acerta cada status de ingresso na mesma transação e só no próprio evento (F06-C2)', async () => {
  const [id, other] = [await createEvent(a, { lotacao: '10' }), await createEvent(a, { lotacao: '10' })];
  await insertTickets(id);
  await insertTickets(other);
  const untouched = await tickets(other);
  const checkedInAt = (await tickets(id)).at(-1).checked_in_at;

  assert.deepEqual(await cancelEvent(env.pool, { eventId: id, organizerId: (await row(id)).organizer_id }), { ok: true });

  const event = await row(id);
  assert.equal(event.status, 'cancelled');
  assert.ok(event.cancelled_at);
  const rows = await tickets(id);
  assert.deepEqual(rows.map((t) => t.status), ['cancelled', 'refunded', 'declined', 'cancelled', 'refunded', 'refunded']);
  assert.deepEqual(rows.at(-1).checked_in_at, checkedInAt);
  assert.deepEqual(await tickets(other), untouched);
  assert.equal((await row(other)).status, 'published');
});

test('dono cancela o evento publicado pela página de gestão (F06-C1)', async () => {
  const id = await createEvent(a, { nome: 'Show cancelado' });
  assert.match((await a.get(manage(id))).body, new RegExp(`action="${manage(id)}/cancelar"`));
  const res = await cancel(a, id);
  assert.equal(res.status, 303);
  assert.equal(res.location, manage(id));
  assert.equal((await row(id)).status, 'cancelled');
  assert.match((await a.get(manage(id))).body, /Situação: <strong>Cancelado/);
});

test('rascunho não pode ser cancelado (F06-C1)', async () => {
  const id = await createEvent(a, {}, { draft: true });
  assert.doesNotMatch((await a.get(manage(id))).body, /\/cancelar"/);
  const res = await cancel(a, id);
  assert.equal(res.status, 409);
  assert.match(res.body, /Só evento publicado pode ser cancelado/);
  assert.equal((await row(id)).status, 'draft');
});

test('dois cancelamentos simultâneos: só um vale (F06-C1)', async () => {
  const id = await createEvent(a);
  const statuses = (await Promise.all([cancel(a, id), cancel(a, id)])).map((r) => r.status);
  assert.deepEqual(statuses.sort(), [303, 409]);
});

test('evento cancelado não oferece nem aceita edição, publicação e cancelamento (F06-C4, X-14)', async () => {
  const id = await createEvent(a, { nome: 'Fora do ar' });
  assert.match((await env.visitor().get('/')).body, /Fora do ar/);
  await cancel(a, id);
  const cancelled = await row(id);

  const { body } = await a.get(manage(id));
  assert.match(body, /Fora do ar/);
  assert.doesNotMatch(body, /name="nome"|\/publicar"|\/cancelar"/);
  for (const [action, form] of [['', eventForm({ nome: 'De volta' })], ['/publicar', {}], ['/cancelar', {}]] as const) {
    assert.equal((await a.post(manage(id) + action, form)).status, 409, action || 'editar');
  }
  assert.deepEqual(await row(id), cancelled);

  assert.doesNotMatch((await env.visitor().get('/')).body, /Fora do ar|De volta/);
  assert.equal((await env.visitor().get(`/eventos/${id}`)).status, 404);
  assert.equal((await buy(buyer, id, CARD.ok)).status, 404);
  assert.equal((await tickets(id)).length, 0);
});

test('outro organizador recebe 404 sem dados e o evento segue publicado (F06-C5)', async () => {
  const id = await createEvent(a, { nome: 'Evento do A' });
  const res = await cancel(b, id);
  assert.equal(res.status, 404);
  assert.doesNotMatch(res.body, /Evento do A/);
  assert.equal((await row(id)).status, 'published');
});

test('participante e visitante não cancelam evento (X-13)', async () => {
  const id = await createEvent(a);
  assert.equal((await cancel(buyer, id)).status, 403);
  const visitor = await cancel(env.visitor(), id);
  assert.equal(visitor.status, 302);
  assert.match(visitor.location!, /^\/entrar/);
  assert.equal((await row(id)).status, 'published');
});
