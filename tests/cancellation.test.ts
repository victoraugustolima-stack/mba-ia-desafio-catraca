import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cancelEvent } from '../src/features/cancellation/cancel.ts';
import { createEvent, createTestEnv, eventForm, SEED, waitFor, type Client, type TestEnv } from './helpers.ts';

const CARD = { ok: '4000000000000001', slowOk: '4000000000000003', slowRefused: '4000000000000004' };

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

/** Espera o gateway responder a todas as compras do evento. */
const allDelivered = (eventId: string) =>
  waitFor(async () => {
    const { rows } = await env.pool.query(
      `SELECT count(*)::int AS open FROM gateway_charges c JOIN tickets t ON t.id = c.ticket_id
       WHERE t.event_id = $1 AND c.delivered_at IS NULL`,
      [eventId],
    );
    return rows[0].open === 0;
  });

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

test('gateway que responde depois do cancelamento não muda o ingresso (X-15)', async () => {
  const id = await createEvent(a, { nome: 'Resposta tardia' });
  await buy(buyer, id, CARD.slowOk);
  await buy(buyer, id, CARD.slowRefused);
  const answerAt = (when: string) =>
    env.pool.query(
      `UPDATE gateway_charges SET respond_at = now() + $2::interval WHERE ticket_id IN (SELECT id FROM tickets WHERE event_id = $1)`,
      [id, when],
    );
  await answerAt('1 hour');
  assert.deepEqual((await tickets(id)).map((t) => t.status), ['pending', 'pending']);
  await cancel(a, id);
  await answerAt('0');
  await allDelivered(id);
  assert.deepEqual((await tickets(id)).map((t) => t.status), ['cancelled', 'cancelled']);
  assert.match((await buyer.get('/meus-ingressos')).body, /Resposta tardia[\s\S]*?<td>cancelado<\/td>/);
});

test('compra que terminou durante a espera do cancelamento é alcançada; a que ficou atrás é recusada (F06-C3)', async () => {
  const eventId = await createEvent(a, { lotacao: '10' });
  const organizerId = (await row(eventId)).organizer_id;
  const queued = (n: number) =>
    waitFor(async () => {
      const { rows } = await env.pool.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      return rows[0].n === n;
    });

  // Segura a trava para montar a fila nesta ordem: compra, cancelamento, compra.
  const holder = await env.pool.connect();
  await holder.query('BEGIN');
  await holder.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [eventId]);
  const first = buy(buyer, eventId, CARD.ok);
  await queued(1);
  const cancelling = cancelEvent(env.pool, { eventId, organizerId });
  await queued(2);
  const last = buy(buyer, eventId, CARD.ok);
  await queued(3);
  await holder.query('COMMIT');
  holder.release();

  assert.equal((await first).status, 303);
  assert.deepEqual(await cancelling, { ok: true });
  assert.equal((await last).status, 404);
  assert.deepEqual((await tickets(eventId)).map((t) => t.status), ['cancelled']);
});

test('20 compras disputando com o cancelamento, em 10 rodadas, não deixam pendente nem confirmado (F06-C3)', async () => {
  for (let round = 0; round < 10; round++) {
    const id = await createEvent(a, { lotacao: '50' });
    // Uma compra já aprovada, para o cancelamento também ter o que estornar.
    await buy(buyer, id, CARD.ok);
    await allDelivered(id);

    const purchases = Array.from({ length: 10 }, () => buy(buyer, id, CARD.ok));
    const cancelling = cancel(a, id);
    purchases.push(...Array.from({ length: 10 }, () => buy(buyer, id, CARD.ok)));
    const results = await Promise.all(purchases);
    assert.equal((await cancelling).status, 303);

    const sold = results.filter((r) => r.status === 303).length;
    assert.equal(results.filter((r) => r.status === 404).length, 20 - sold, `rodada ${round}`);
    const check = async () => {
      const statuses = (await tickets(id)).map((t) => t.status);
      assert.equal(statuses.length, sold + 1, `rodada ${round}`);
      assert.ok(statuses.every((s) => s === 'cancelled' || s === 'refunded'), `rodada ${round}: ${statuses}`);
    };
    await check();
    await allDelivered(id);
    await check();
  }
});
