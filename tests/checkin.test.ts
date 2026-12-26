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
