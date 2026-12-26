import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from '../../db.ts';
import { field, isEmail } from '../../lib/form.ts';
import { html } from '../../lib/html.ts';
import { newId } from '../../lib/ids.ts';
import { errorText, page, send } from '../../lib/layout.ts';
import { hashPassword, verifyPassword } from './passwords.ts';
import { endSession, startSession, type User } from './session.ts';

/**
 * Só aceita caminho deste site. Confere o caminho já normalizado: `/.//mau.example` vira
 * `//mau.example`, que o navegador leria como outro site.
 */
function safeNext(value: string): string | null {
  if (!value.startsWith('/')) return null;
  const url = URL.parse(value, 'http://catraca.invalid');
  if (url?.origin !== 'http://catraca.invalid' || url.pathname.startsWith('//')) return null;
  return url.pathname + url.search;
}

const signupPage = (req: FastifyRequest, values = { name: '', email: '' }, error?: string) =>
  page(req, 'Criar conta', html`<section>${errorText(error)}
<form method="post" action="/cadastro">
<label>Nome <input name="nome" value="${values.name}" autocomplete="name" required></label>
<label>E-mail <input name="email" type="email" value="${values.email}" autocomplete="email" required></label>
<label>Senha (mínimo 8 caracteres) <input name="senha" type="password" autocomplete="new-password" minlength="8" required></label>
<button>Criar conta</button></form></section>`);

const loginPage = (req: FastifyRequest, next: string, email = '', error?: string) =>
  page(req, 'Entrar', html`<section>${errorText(error)}
<form method="post" action="/entrar"><input type="hidden" name="next" value="${next}">
<label>E-mail <input name="email" type="email" value="${email}" autocomplete="email" required></label>
<label>Senha <input name="senha" type="password" autocomplete="current-password" required></label>
<button>Entrar</button></form>
<p>Ainda não tem conta? <a href="/cadastro">Criar conta</a></p></section>`);

export function registerAuthRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/cadastro', async (req, reply) => send(reply, signupPage(req)));

  app.post('/cadastro', async (req, reply) => {
    const name = field(req.body, 'nome');
    const email = field(req.body, 'email').toLowerCase();
    const password = String((req.body as { senha?: unknown } | undefined)?.senha ?? '');
    const fail = (message: string) => send(reply, signupPage(req, { name, email }, message), 422);
    if (!name) return fail('Informe o nome');
    if (!isEmail(email)) return fail('Informe um e-mail válido');
    if (password.length < 8) return fail('A senha precisa ter pelo menos 8 caracteres');

    const id = newId('usr');
    const created = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')
       ON CONFLICT (email) DO NOTHING`,
      [id, name, email, await hashPassword(password)],
    );
    if (!created.rowCount) return fail('Já existe uma conta com este e-mail');
    await startSession(pool, reply, id);
    return reply.redirect('/', 303);
  });

  app.get<{ Querystring: { next?: string } }>('/entrar', async (req, reply) =>
    send(reply, loginPage(req, field(req.query, 'next'))),
  );

  app.post('/entrar', async (req, reply) => {
    const email = field(req.body, 'email').toLowerCase();
    const password = String((req.body as { senha?: unknown } | undefined)?.senha ?? '');
    const next = field(req.body, 'next');
    const { rows } = await pool.query<User & { password_hash: string }>('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return send(reply, loginPage(req, next, email, 'E-mail ou senha incorretos'), 401);
    }
    await startSession(pool, reply, user.id);
    return reply.redirect(safeNext(next) ?? (user.role === 'organizer' ? '/organizador' : '/'), 303);
  });

  app.post('/sair', async (req, reply) => {
    await endSession(pool, req, reply);
    return reply.redirect('/', 303);
  });
}
