/**
 * Fluxo do avaliador, passos 2 a 16, por HTTP. Os números nos nomes são os dos passos.
 * Trechos independentes correm juntos, para as esperas de 45 s do gateway não se somarem.
 */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.ts';
import { SEED } from '../src/seed.ts';

const { port, partnerApiKey: KEY, gatewayDelayScale } = loadConfig();
const WEB = `http://127.0.0.1:${port}`;
assert.equal(gatewayDelayScale, 1, 'o fluxo exige o modo padrão: suba sem GATEWAY_DELAY_SCALE');

const run = Date.now().toString(36);
const CARD = (suffix: string) => `400000000000${suffix}`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const since = (start: number, seconds: number) => sleep(Math.max(0, start + seconds * 1000 - Date.now()));
const step = (n: number, text: string) => console.log(`ok  passo ${String(n).padStart(2)}  ${text}`);
const inDays = (days: number) => new Date(Date.now() + days * 24 * 3600 * 1000).toISOString().slice(0, 16);

async function until(probe: () => Promise<boolean>, seconds: number, what: string) {
  const deadline = Date.now() + seconds * 1000;
  while (!(await probe())) {
    assert.ok(Date.now() < deadline, `prazo de ${seconds} s esgotado: ${what}`);
    await sleep(200);
  }
}

class Browser {
  private cookie = '';
  async open(path: string, form?: Record<string, string>) {
    const res = await fetch(WEB + path, {
      method: form ? 'POST' : 'GET',
      headers: { cookie: this.cookie },
      redirect: 'manual',
      ...(form && { body: new URLSearchParams(form) }),
    });
    for (const c of res.headers.getSetCookie()) this.cookie = c.split(';')[0]!;
    return { status: res.status, location: res.headers.get('location') ?? '', body: await res.text() };
  }
  static async login(user: { email: string; password: string }) {
    const browser = new Browser();
    assert.equal((await browser.open('/entrar', { email: user.email, senha: user.password })).status, 303);
    return browser;
  }
}

type Json = Record<string, unknown>;
async function api<T = Json>(path: string, body?: unknown, headers: Record<string, string> = { 'x-api-key': KEY }) {
  const res = await fetch(`${WEB}/api/partner${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, ...(body !== undefined && { 'content-type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as T };
}

type Listed = { id: string; name: string; startsAt: string; priceCents: number; availableSeats: number };
const listed = async (id: string) => (await api<Listed[]>('/events')).body.find((e) => e.id === id);
const buy = (eventId: string, suffix: string, buyerEmail = 'fluxo@example.com') =>
  api<{ ticketId: string; code: string; status: string }>(`/events/${eventId}/purchases`, { buyerEmail, cardNumber: CARD(suffix) });
const status = async (ticketId: string) => (await api(`/tickets/${ticketId}`)).body.status;
const becomes = (ticketId: string, expected: string, seconds: number) =>
  until(async () => (await status(ticketId)) === expected, seconds, `ingresso ${expected}`);

const manage = (id: string) => `/organizador/eventos/${id}`;
const eventForm = (nome: string, lotacao: number, preco: string, inicio = inDays(30)) => ({ nome, inicio, local: 'Bar do Zé', lotacao: String(lotacao), preco });

async function create(organizer: Browser, nome: string, lotacao: number, preco: string, publish = true) {
  const res = await organizer.open('/organizador/eventos', eventForm(nome, lotacao, preco));
  assert.equal(res.status, 303, `criar ${nome}`);
  if (publish) assert.equal((await organizer.open(`${res.location}/publicar`, {})).status, 303);
  return res.location.split('/').at(-1)!;
}

async function panel(organizer: Browser, id: string) {
  const { body } = await organizer.open(manage(id));
  return Object.fromEntries([...body.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([^<]+)<\/dd>/g)].map((m) => [m[1]!, m[2]!]));
}
const numbers = (confirmados: number, pendentes: number, checkins: number, vagas: number, receita: string, estornados: number) => ({
  Confirmados: String(confirmados), Pendentes: String(pendentes), 'Check-ins': String(checkins),
  'Vagas disponíveis': String(vagas), Receita: receita, Estornados: String(estornados),
});

const MESSAGES = ['Ingresso inválido para este evento', 'Evento cancelado', 'Ingresso não confirmado', 'Ingresso já utilizado', 'Entrada liberada'];
async function checkIn(organizer: Browser, id: string, codigo: string, expected: string) {
  const { body } = await organizer.open(`${manage(id)}/checkin`, { codigo });
  assert.ok(body.includes(expected), `check-in de ${codigo}: esperava "${expected}"`);
  for (const other of MESSAGES) if (other !== expected && other !== 'Evento cancelado') assert.ok(!body.includes(other), `check-in de ${codigo}: veio também "${other}"`);
}

const [a, b, seedParticipant, visitor] = [await Browser.login(SEED.organizerA), await Browser.login(SEED.organizerB), await Browser.login(SEED.participant), new Browser()];

async function steps2to11() {
  const name = `E1 ${run}`;
  const e1 = await create(a, name, 2, '100,00', false);
  assert.ok(!(await visitor.open('/')).body.includes(name));
  assert.equal(await listed(e1), undefined);
  step(2, 'rascunho fora da vitrine e da API');

  const past = `Passado ${run}`;
  assert.equal((await a.open('/organizador/eventos', eventForm(past, 2, '100,00', inDays(-1)))).status, 422);
  assert.ok(!(await a.open('/organizador')).body.includes(past));
  step(3, 'data de ontem rejeitada');

  await a.open(`${manage(e1)}/publicar`, {});
  assert.ok((await visitor.open('/')).body.includes(name));
  const onSale = await listed(e1);
  assert.deepEqual([onSale?.availableSeats, onSale?.priceCents, onSale?.name], [2, 10000, name]);
  step(4, 'publicado aparece com 2 vagas e 10000 centavos');

  const buyer = new Browser();
  await buyer.open('/cadastro', { nome: 'Nova Conta', email: `novo.${run}@example.com`, senha: 'segredo123' });
  await buyer.open(`/eventos/${e1}/comprar`, { cartao: CARD('0001') });
  const mine = async () => (await buyer.open('/meus-ingressos')).body;
  assert.match(await mine(), /pendente/);
  await until(async () => /confirmado/.test(await mine()), 5, 'compra da vitrine confirmada');
  const c1 = /<code>([A-Z0-9]+)<\/code>/.exec(await mine())![1]!;
  assert.ok((await mine()).includes(name));
  step(5, 'conta nova compra; pendente, depois confirmado');

  const t2At = Date.now();
  const t2 = await buy(e1, '0004', 't2@example.com');
  assert.deepEqual([t2.status, t2.body.status], [202, 'pending']);
  assert.equal((await listed(e1))?.availableSeats, 0);
  step(6, 'pendente ocupa a última vaga');

  const soldOut = await buy(e1, '0001');
  assert.deepEqual([soldOut.status, soldOut.body], [409, { error: 'sold_out' }]);
  assert.match((await buyer.open(`/eventos/${e1}`)).body, /Ingressos esgotados/);
  assert.equal(await status(t2.body.ticketId), 'pending');
  step(7, 'esgotado na API e na vitrine');

  await since(t2At, 45);
  assert.equal(await status(t2.body.ticketId), 'declined');
  assert.equal((await listed(e1))?.availableSeats, 1);
  await becomes((await buy(e1, '0001')).body.ticketId, 'confirmed', 5);
  step(8, 'recusa devolve a vaga e T3 confirma');

  assert.equal((await a.open(manage(e1), eventForm(name, 1, '100,00'))).status, 422);
  assert.equal((await a.open(manage(e1), eventForm(name, 3, '150,00'))).status, 303);
  await becomes((await buy(e1, '0001')).body.ticketId, 'confirmed', 5);
  assert.deepEqual(await panel(a, e1), numbers(3, 0, 0, 0, 'R$ 350,00', 0));
  step(9, 'lotação protegida e receita de R$ 350,00');

  await checkIn(a, e1, c1, 'Entrada liberada');
  await checkIn(a, e1, c1, 'Ingresso já utilizado');
  await checkIn(a, e1, t2.body.code, 'Ingresso não confirmado');
  await checkIn(a, e1, 'ZZZZZZZZ', 'Ingresso inválido para este evento');
  assert.deepEqual(await panel(a, e1), numbers(3, 0, 1, 0, 'R$ 350,00', 0));
  step(10, 'mensagens do check-in e Check-ins 1');

  assert.ok(!(await b.open('/organizador')).body.includes(name));
  const e2 = await create(b, `E2 ${run}`, 1, '20,00');
  const c3 = await buy(e2, '0001');
  for (const [who, expected] of [[b, 404], [seedParticipant, 403], [visitor, 302]] as const) {
    const res = await who.open(manage(e1));
    assert.equal(res.status, expected);
    for (const leak of [name, 'R$', 'Confirmados', c1]) assert.ok(!res.body.includes(leak), `gestão alheia expõe ${leak}`);
  }
  await becomes(c3.body.ticketId, 'confirmed', 5);
  await checkIn(a, e1, c3.body.code, 'Ingresso inválido para este evento');
  step(11, 'isolamento entre organizadores, participante e visitante');
}

async function steps12to14() {
  const name = `E3 ${run}`;
  const e3 = await create(a, name, 5, '50,00');
  const t5At = Date.now();
  const t5 = (await buy(e3, '0003')).body;
  const t6 = (await buy(e3, '0001')).body;
  await becomes(t6.ticketId, 'confirmed', 5);
  assert.equal((await a.open(`${manage(e3)}/cancelar`, { confirmo: 'sim' })).status, 303);
  assert.ok(Date.now() - t5At < 30_000);
  step(12, 'E3 cancelado com T5 ainda pendente');

  assert.ok(!(await visitor.open('/')).body.includes(name));
  assert.equal(await listed(e3), undefined);
  const refused = await buy(e3, '0001');
  assert.deepEqual([refused.status, refused.body], [404, { error: 'event_not_available' }]);
  await becomes(t6.ticketId, 'refunded', 10);
  await becomes(t5.ticketId, 'cancelled', 10);
  assert.ok(!(await a.open(manage(e3))).body.includes('name="nome"'));
  assert.equal((await a.open(manage(e3), eventForm('Voltei', 5, '50,00'))).status, 409);
  step(13, 'E3 fora de venda, ingressos estornado e cancelado, sem edição');

  await since(t5At, 45);
  assert.deepEqual([await status(t5.ticketId), await status(t6.ticketId)], ['cancelled', 'refunded']);
  await checkIn(a, e3, t6.code, 'Evento cancelado');
  assert.deepEqual(await panel(a, e3), numbers(0, 0, 0, 0, 'R$ 0,00', 1));
  step(14, 'resposta atrasada não muda nada e painel zerado com 1 estorno');
}

async function step15() {
  for (const label of ['E4', 'E5']) {
    const id = await create(a, `${label} ${run}`, 5, '10,00');
    const codes = (await Promise.all(Array.from({ length: 30 }, (_, i) => buy(id, '0001', `carga${i}@example.com`)))).map((r) => r.status);
    assert.deepEqual([codes.filter((c) => c === 202).length, codes.filter((c) => c === 409).length], [5, 25], label);
    await until(async () => (await panel(a, id)).Confirmados === '5', 10, `${label} com 5 confirmados`);
    assert.equal((await panel(a, id))['Vagas disponíveis'], '0');
  }
  step(15, 'duas rajadas de 30 compras: 5 vendidas e 25 recusadas em cada');
}

async function step16() {
  const id = await create(a, `E6 ${run}`, 5, '10,00');
  const purchase = { buyerEmail: 'x@example.com', cardNumber: CARD('0001') };
  for (const headers of [{}, { 'x-api-key': 'errada' }] as Record<string, string>[]) {
    for (const res of [await api('/events', undefined, headers), await api(`/events/${id}/purchases`, purchase, headers), await api('/tickets/tkt_x', undefined, headers)]) {
      assert.deepEqual([res.status, res.body], [401, { error: 'unauthorized' }]);
    }
  }
  const invalid = await api(`/events/${id}/purchases`, { ...purchase, cardNumber: '123' });
  assert.deepEqual([invalid.status, invalid.body], [422, { error: 'invalid_request' }]);
  const missing = await api('/tickets/tkt_inexistente');
  assert.deepEqual([missing.status, missing.body], [404, { error: 'ticket_not_found' }]);
  step(16, 'erros da API');
}

const results = await Promise.allSettled([steps2to11(), steps12to14(), step15(), step16()]);
const failures = results.filter((r) => r.status === 'rejected');
for (const { reason } of failures) console.error(`\nFALHOU: ${reason?.stack ?? reason}`);
console.log(failures.length ? '\nFLUXO: FALHOU' : '\nFLUXO: ok');
process.exit(failures.length ? 1 : 0);
