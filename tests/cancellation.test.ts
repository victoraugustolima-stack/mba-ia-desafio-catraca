import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cancelEvent } from '../src/features/cancellation/cancel.ts';
import { createEvent, createTestEnv, SEED, type Client, type TestEnv } from './helpers.ts';

let env: TestEnv;
let a: Client;
before(async () => {
  env = await createTestEnv();
  a = await env.login(SEED.organizerA);
});
after(() => env.close());

const row = async (id: string) => (await env.pool.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const tickets = async (eventId: string) =>
  (await env.pool.query('SELECT * FROM tickets WHERE event_id = $1 ORDER BY created_at', [eventId])).rows;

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
