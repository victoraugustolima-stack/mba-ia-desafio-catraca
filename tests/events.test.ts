import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createEvent, createTestEnv, eventForm, SEED, type Client, type TestEnv } from './helpers.ts';

let env: TestEnv;
let a: Client;
let b: Client;
before(async () => {
  env = await createTestEnv();
  a = await env.login(SEED.organizerA);
  b = await env.login(SEED.organizerB);
});
after(() => env.close());

const row = async (id: string) => (await env.pool.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];
const count = async () => (await env.pool.query('SELECT count(*)::int AS n FROM events')).rows[0].n as number;
const manage = (id: string) => `/organizador/eventos/${id}`;

const INVALID: Record<string, string>[] = [
  { nome: ' ' }, { local: '' }, { inicio: '' }, { inicio: new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 16) },
  { lotacao: '0' }, { lotacao: '-1' }, { lotacao: '1.5' }, { lotacao: 'abc' }, { lotacao: '99999999999' },
  { preco: '0' }, { preco: '0,00' }, { preco: '-10' }, { preco: 'abc' }, { preco: '99999999999' },
];

test('evento nasce rascunho, fora da vitrine (F02-C1, X-01)', async () => {
  const id = await createEvent(a, { nome: 'Rascunho secreto' }, { draft: true });
  const event = await row(id);
  assert.equal(event.status, 'draft');
  assert.equal(event.capacity, 2);
  assert.equal(event.price_cents, 10000);
  const owner = await env.pool.query('SELECT email FROM users WHERE id = $1', [event.organizer_id]);
  assert.equal(owner.rows[0].email, SEED.organizerA.email);
  assert.doesNotMatch((await env.visitor().get('/')).body, /Rascunho secreto/);
  assert.equal((await env.visitor().get(`/eventos/${id}`)).status, 404);
});

test('dados inválidos são rejeitados ao criar e ao editar (F02-C2)', async () => {
  const id = await createEvent(a);
  const [before, total] = [await row(id), await count()];
  for (const bad of INVALID) {
    const created = await a.post('/organizador/eventos', eventForm(bad));
    assert.equal(created.status, 422, `criar ${JSON.stringify(bad)}`);
    assert.match(created.body, /role="alert"/);
    assert.equal((await a.post(manage(id), eventForm(bad))).status, 422, `editar ${JSON.stringify(bad)}`);
  }
  assert.equal(await count(), total);
  assert.deepEqual(await row(id), before);
});

test('publicar leva à vitrine e a edição aparece nela (F02-C3, F02-C4)', async () => {
  const id = await createEvent(a, { nome: 'Show <b>X</b>', local: 'Porão' });
  const showcase = (await env.visitor().get('/')).body;
  assert.match(showcase, /Show &lt;b&gt;X&lt;\/b&gt;/);
  assert.match(showcase, /Porão · R\$ 100,00/);
  assert.equal((await a.post(manage(id), eventForm({ nome: 'Show Y', preco: '150' }))).status, 303);
  assert.match((await env.visitor().get(`/eventos/${id}`)).body, /Show Y[\s\S]*R\$ 150,00/);
  assert.match((await a.get(manage(id))).body, /value="Show Y"/);
});

test('organizador não vê nem opera evento alheio (F02-C5)', async () => {
  const id = await createEvent(a, { nome: 'Só do A' }, { draft: true });
  const before = await row(id);
  assert.doesNotMatch((await b.get('/organizador')).body, /Só do A/);
  for (const res of [await b.get(manage(id)), await b.post(manage(id), eventForm()), await b.post(`${manage(id)}/publicar`)]) {
    assert.equal(res.status, 404);
    assert.doesNotMatch(res.body, /Só do A|Bar do Zé/);
  }
  assert.deepEqual(await row(id), before);
  assert.equal((await b.get(manage('evt_naoexiste'))).status, 404);
  assert.equal((await b.get(manage('%00'))).status, 404);
});

test('participante e visitante não criam nem gerem evento (X-01)', async () => {
  const id = await createEvent(a, { nome: 'Restrito' }, { draft: true });
  const total = await count();
  const participant = await env.login(SEED.participant);
  for (const [client, status] of [[participant, 403], [env.visitor(), 302]] as const) {
    for (const res of [await client.get(manage(id)), await client.post('/organizador/eventos', eventForm()), await client.post(`${manage(id)}/publicar`)]) {
      assert.equal(res.status, status);
      assert.doesNotMatch(res.body, /Restrito/);
    }
  }
  assert.equal(await count(), total);
  assert.equal((await row(id)).status, 'draft');
});

test('evento cancelado é terminal (F02-C6)', async () => {
  const id = await createEvent(a, { nome: 'Cancelado' });
  await env.pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [id]);
  const before = await row(id);
  assert.doesNotMatch((await env.visitor().get('/')).body, /Cancelado/);
  assert.equal((await env.visitor().get(`/eventos/${id}`)).status, 404);
  assert.equal((await a.post(manage(id), eventForm())).status, 409);
  assert.equal((await a.post(`${manage(id)}/publicar`)).status, 409);
  assert.doesNotMatch((await a.get(manage(id))).body, /name="nome"/);
  assert.deepEqual(await row(id), before);
});
