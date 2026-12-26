import type { Pool } from './db.ts';
import { hashPassword } from './features/auth/passwords.ts';
import { newId } from './lib/ids.ts';

/** Credenciais locais, documentadas no README. */
export const SEED = {
  organizerA: { name: 'Organizador A', email: 'organizador.a@catraca.test', password: 'catraca-org-a', role: 'organizer' },
  organizerB: { name: 'Organizador B', email: 'organizador.b@catraca.test', password: 'catraca-org-b', role: 'organizer' },
  participant: { name: 'Participante', email: 'participante@catraca.test', password: 'catraca-part', role: 'participant' },
} as const;

/** Pode rodar quantas vezes for: recria o que falta e restaura as credenciais documentadas. */
export async function seed(pool: Pool): Promise<void> {
  for (const user of Object.values(SEED)) {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role`,
      [newId('usr'), user.name, user.email, await hashPassword(user.password), user.role],
    );
  }
}
