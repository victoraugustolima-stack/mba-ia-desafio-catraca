import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { migrate } from '../src/db.ts';
import { seed } from '../src/seed.ts';
import { createTestEnv, SEED, type TestEnv } from './helpers.ts';

let env: TestEnv;
before(async () => void (env = await createTestEnv()));
after(() => env.close());

const countUsers = async () => (await env.pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n as number;

test('migrar e rodar a seed de novo não duplica nem falha (F01-C2)', async () => {
  const total = await countUsers();
  await migrate(env.pool);
  await seed(env.pool);
  assert.equal(await countUsers(), total);
  await env.login(SEED.organizerA);
  await env.login(SEED.organizerB);
  await env.login(SEED.participant);
});

test('visitante cria conta, sai e entra de novo (F01-C5)', async () => {
  const client = env.visitor();
  const signup = await client.post('/cadastro', { nome: 'Ana', email: 'Ana@Example.com', senha: 'segredo123' });
  assert.equal(signup.status, 303);
  assert.match((await client.get('/')).body, /Ana/);
  await client.post('/sair');
  assert.match((await client.get('/')).body, /Criar conta/);
  await env.login({ email: 'ana@example.com', password: 'segredo123' });
});

test('cadastro inválido ou repetido não cria conta (F01-C5)', async () => {
  const total = await countUsers();
  const valid = { nome: 'Bia', email: 'bia@example.com', senha: 'segredo123' };
  for (const bad of [{ nome: ' ' }, { email: 'bia' }, { email: 'bia@exemplo' }, { senha: 'curta' }, { email: SEED.participant.email.toUpperCase() }]) {
    const res = await env.visitor().post('/cadastro', { ...valid, ...bad });
    assert.equal(res.status, 422, JSON.stringify(bad));
    assert.match(res.body, /role="alert"/);
  }
  assert.equal(await countUsers(), total);
});

test('cadastro nunca cria organizador (F01-C6)', async () => {
  const client = env.visitor();
  await client.post('/cadastro', { nome: 'Eva', email: 'eva@example.com', senha: 'segredo123', role: 'organizer', papel: 'organizer' });
  assert.equal((await client.get('/organizador')).status, 403);
});

test('área de organizador: visitante vai ao login, participante é negado (F01-C7)', async () => {
  const visitor = await env.visitor().get('/organizador');
  assert.equal(visitor.status, 302);
  assert.equal(visitor.location, '/entrar?next=%2Forganizador');
  assert.equal((await (await env.login(SEED.participant)).get('/organizador')).status, 403);
  assert.equal((await (await env.login(SEED.organizerA)).get('/organizador')).status, 200);
});

test('login com senha errada falha e o retorno fica dentro do site', async () => {
  const wrong = await env.visitor().post('/entrar', { email: SEED.organizerA.email, senha: 'errada' });
  assert.equal(wrong.status, 401);
  const credentials = { email: SEED.participant.email, senha: SEED.participant.password };
  for (const next of ['https://mau.example', '//mau.example', '/\\mau.example', '/.//mau.example', '/x/..//mau.example', '/%2e//mau.example', 'javascript:alert(1)']) {
    assert.equal((await env.visitor().post('/entrar', { ...credentials, next })).location, '/', next);
  }
  assert.equal((await env.visitor().post('/entrar', { ...credentials, next: '/eventos/evt_1' })).location, '/eventos/evt_1');
});
