import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CHECK_IN_MESSAGES, checkIn } from '../src/features/checkin/checkin.ts';
import { withTx } from '../src/db.ts';
import { newId, newTicketCode } from '../src/lib/ids.ts';
import { createEvent, createTestEnv, SEED, waitFor, type Client, type TestEnv } from './helpers.ts';

let env: TestEnv;
let a: Client;
let organizerId: string;
before(async () => {
  env = await createTestEnv();
  a = await env.login(SEED.organizerA);
  organizerId = (await env.pool.query('SELECT id FROM users WHERE email = $1', [SEED.organizerA.email])).rows[0].id;
});
after(() => env.close());

/** Ingresso gravado direto no estado pedido. */
async function ticket(eventId: string, status = 'confirmed', used = false) {
  const code = newTicketCode();
  await env.pool.query(
    `INSERT INTO tickets (id, event_id, code, status, channel, buyer_email, price_cents, checked_in_at)
     VALUES ($1, $2, $3, $4, 'partner', 'ana@example.com', 10000, CASE WHEN $5 THEN now() END)`,
    [newId('tkt'), eventId, code, status, used],
  );
  return code;
}
const row = async (code: string) =>
  (await env.pool.query('SELECT status, checked_in_at FROM tickets WHERE code = $1', [code])).rows[0];
const check = (eventId: string, code: string) => checkIn(env.pool, { eventId, organizerId, code });

test('as situações de R10 seguem a ordem de precedência (F05-C1)', async () => {
  const other = await createEvent(a);
  const open = await createEvent(a, { lotacao: '20' });
  const cancelled = await createEvent(a, { lotacao: '20' });
  await env.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [cancelled]);

  for (const eventId of [open, cancelled]) {
    for (const code of ['ZZZZZZZZ', '', await ticket(other), await ticket(other, 'confirmed', true)]) {
      assert.equal(await check(eventId, code), 'invalid', `"${code}"`);
    }
  }
  for (const used of [false, true]) {
    for (const status of ['pending', 'declined', 'cancelled', 'refunded', 'confirmed']) {
      assert.equal(await check(cancelled, await ticket(cancelled, status, used)), 'event_cancelled', status);
      if (status !== 'confirmed') assert.equal(await check(open, await ticket(open, status, used)), 'not_confirmed', status);
    }
  }
  assert.equal(await check(open, await ticket(open, 'confirmed', true)), 'already_used');
  assert.equal(await check(open, await ticket(open)), 'admitted');
  assert.deepEqual(CHECK_IN_MESSAGES, {
    invalid: 'Ingresso inválido para este evento',
    event_cancelled: 'Evento cancelado',
    not_confirmed: 'Ingresso não confirmado',
    already_used: 'Ingresso já utilizado',
    admitted: 'Entrada liberada',
  });
});

test('a entrada é registrada à parte, uma vez, sem mudar o status (F05-C3)', async () => {
  const id = await createEvent(a);
  const code = await ticket(id);
  assert.equal(await check(id, ` ${code.toLowerCase()} `), 'admitted');
  const first = await row(code);
  assert.equal(first.status, 'confirmed');
  assert.ok(first.checked_in_at);
  assert.equal(await check(id, code), 'already_used');
  assert.deepEqual(await row(code), first);

  const pending = await ticket(id, 'pending');
  assert.equal(await check(id, pending), 'not_confirmed');
  assert.deepEqual(await row(pending), { status: 'pending', checked_in_at: null });
});

test('check-ins simultâneos do mesmo código liberam uma só entrada (F05-C2)', async () => {
  const id = await createEvent(a, { lotacao: '10' });
  for (let round = 0; round < 10; round++) {
    const code = await ticket(id);
    const results = await Promise.all(Array.from({ length: 10 }, () => check(id, code)));
    assert.equal(results.filter((r) => r === 'admitted').length, 1, `rodada ${round}`);
    assert.equal(results.filter((r) => r === 'already_used').length, 9, `rodada ${round}`);
  }
});

test('check-in que espera um cancelamento em curso não libera a entrada (F05-C1, F05-C2)', async () => {
  const id = await createEvent(a);
  const code = await ticket(id);
  let waiting: Promise<string>;
  await withTx(env.pool, async (tx) => {
    await tx.query('SELECT 1 FROM events WHERE id = $1 FOR UPDATE', [id]);
    waiting = check(id, code);
    await waitFor(async () => (await env.pool.query(
      `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    )).rowCount);
    await tx.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
    await tx.query(`UPDATE tickets SET status = 'refunded' WHERE event_id = $1`, [id]);
  });
  assert.equal(await waiting!, 'event_cancelled');
  assert.equal((await row(code)).checked_in_at, null);
});

const post = (client: Client, eventId: string, codigo: string) => client.post(`/organizador/eventos/${eventId}/checkin`, { codigo });
const message = (body: string) => /role="status">([^<]*)</.exec(body)?.[1];

test('só o dono do evento faz check-in nele (F05-C4)', async () => {
  const id = await createEvent(a, { nome: 'Evento só de A' });
  const code = await ticket(id);
  const res = await post(await env.login(SEED.organizerB), id, code);
  assert.equal(res.status, 404);
  assert.doesNotMatch(res.body, /Evento só de A/);
  assert.equal((await row(code)).checked_in_at, null);
  assert.equal((await post(a, 'evt_naoexiste', code)).status, 404);
});

test('participante e visitante não fazem check-in (X-10)', async () => {
  const id = await createEvent(a);
  const code = await ticket(id);
  assert.equal((await post(await env.login(SEED.participant), id, code)).status, 403);
  const visitor = await post(env.visitor(), id, code);
  assert.equal(visitor.status, 302);
  assert.match(visitor.location!, /^\/entrar/);
  assert.equal((await row(code)).checked_in_at, null);
});

test('código de um evento não vale na gestão de outro (X-11)', async () => {
  const [one, other] = [await createEvent(a), await createEvent(a)];
  const code = await ticket(one);
  const res = await post(a, other, code);
  assert.equal(res.status, 200);
  assert.equal(message(res.body), 'Ingresso inválido para este evento');
  assert.equal((await row(code)).checked_in_at, null);
  assert.equal(message((await post(a, one, code)).body), 'Entrada liberada');
});

test('código de "Meus ingressos" só libera depois da aprovação do gateway (X-12)', async () => {
  // Atraso lento na escala 0,05: cerca de 1,5 a 2 s, folga para o check-in ainda pendente.
  const slow = await createTestEnv({ gatewayDelayScale: 0.05 });
  try {
    const organizer = await slow.login(SEED.organizerA);
    const buyer = await slow.login(SEED.participant);
    const buyAndRead = async (cartao: string) => {
      const id = await createEvent(organizer);
      await buyer.post(`/eventos/${id}/comprar`, { cartao });
      const code = /<code>([^<]+)<\/code>/.exec((await buyer.get('/meus-ingressos')).body)![1]!;
      const settled = (status: string) =>
        waitFor(async () => (await slow.pool.query('SELECT 1 FROM tickets WHERE code = $1 AND status = $2', [code, status])).rowCount);
      return { attempt: async () => message((await post(organizer, id, code)).body), settled };
    };

    const approved = await buyAndRead('4000000000000003');
    assert.equal(await approved.attempt(), 'Ingresso não confirmado');
    await approved.settled('confirmed');
    assert.equal(await approved.attempt(), 'Entrada liberada');
    assert.equal(await approved.attempt(), 'Ingresso já utilizado');

    const refused = await buyAndRead('4000000000000002');
    await refused.settled('declined');
    assert.equal(await refused.attempt(), 'Ingresso não confirmado');
  } finally {
    await slow.close();
  }
});
