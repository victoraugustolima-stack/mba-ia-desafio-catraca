import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from '../../db.ts';
import { HttpError } from '../../lib/layout.ts';

export type User = { id: string; name: string; email: string; role: 'participant' | 'organizer' };

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

const COOKIE = 'catraca_sessao';
const MAX_AGE_SECONDS = 7 * 24 * 3600;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export function registerSession(app: FastifyInstance, pool: Pool) {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    const token = req.cookies[COOKIE];
    if (!token) return;
    const { rows } = await pool.query<User>(
      `SELECT u.id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash(token)],
    );
    req.user = rows[0] ?? null;
  });
}

export async function startSession(pool: Pool, reply: FastifyReply, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [hash(token), userId, MAX_AGE_SECONDS],
  );
  reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: MAX_AGE_SECONDS });
}

export async function endSession(pool: Pool, req: FastifyRequest, reply: FastifyReply) {
  const token = req.cookies[COOKIE];
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hash(token)]);
  reply.clearCookie(COOKIE, { path: '/' });
}

function requireRole(role: User['role'], loginReturnsTo: (req: FastifyRequest) => string) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    if (!req.user) return reply.redirect(`/entrar?next=${encodeURIComponent(loginReturnsTo(req))}`);
    if (req.user.role !== role) throw new HttpError(403, 'Você não tem acesso a esta página');
  };
}

/** Guardas de rota (preHandler). Depois do login, volta à página pedida; em POST, à inicial da área. */
export const requireOrganizer = requireRole('organizer', (req) => (req.method === 'GET' ? req.url : '/organizador'));
export const requireParticipant = requireRole('participant', (req) => (req.method === 'GET' ? req.url : '/'));
