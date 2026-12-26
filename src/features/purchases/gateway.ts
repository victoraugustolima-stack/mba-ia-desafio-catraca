import type { FastifyBaseLogger } from 'fastify';
import { withTx, type Pool, type Tx } from '../../db.ts';
import { lockEvent } from '../events/model.ts';

export type Outcome = 'approved' | 'declined';

const FAST: [number, number] = [2000, 4500];
const SLOW: [number, number] = [30_000, 39_500];

// Faixas um pouco menores que as do brief: a entrega periódica soma até 200 ms.
const BY_CARD_SUFFIX: Record<string, { outcome: Outcome; range: [number, number] }> = {
  '0001': { outcome: 'approved', range: FAST },
  '0002': { outcome: 'declined', range: FAST },
  '0003': { outcome: 'approved', range: SLOW },
  '0004': { outcome: 'declined', range: SLOW },
};

/** Como o gateway simulado vai responder a este cartão, e em quanto tempo. */
export function simulateCharge(cardNumber: string): { outcome: Outcome; delayMs: number } {
  const { outcome, range } = BY_CARD_SUFFIX[cardNumber.slice(-4)] ?? { outcome: 'declined', range: FAST };
  return { outcome, delayMs: range[0] + Math.random() * (range[1] - range[0]) };
}

/** Registra a cobrança na transação da compra. O número do cartão não é gravado. */
export async function openCharge(tx: Tx, ticketId: string, cardNumber: string, delayScale: number) {
  const { outcome, delayMs } = simulateCharge(cardNumber);
  await tx.query(
    `INSERT INTO gateway_charges (ticket_id, outcome, respond_at)
     VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))`,
    [ticketId, outcome, (delayMs * delayScale) / 1000],
  );
}

/**
 * Aplica a resposta do gateway (R08). Só altera ingresso pendente: resposta que chega
 * depois do cancelamento do evento é descartada (R11). Devolve se o status mudou.
 */
export async function applyGatewayResponse(pool: Pool, ticketId: string, outcome: Outcome): Promise<boolean> {
  return withTx(pool, async (tx) => {
    const { rows } = await tx.query<{ event_id: string }>('SELECT event_id FROM tickets WHERE id = $1', [ticketId]);
    if (!rows[0]) return false;
    await lockEvent(tx, rows[0].event_id);
    const updated = await tx.query(
      `UPDATE tickets SET status = $2, settled_at = now() WHERE id = $1 AND status = 'pending'`,
      [ticketId, outcome === 'approved' ? 'confirmed' : 'declined'],
    );
    await tx.query('UPDATE gateway_charges SET delivered_at = now() WHERE ticket_id = $1', [ticketId]);
    return updated.rowCount === 1;
  });
}

const POLL_MS = 200;

/** Faz o papel do gateway chamando de volta: entrega as respostas vencidas. Devolve como parar. */
export function startGatewayDelivery(pool: Pool, log: FastifyBaseLogger): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout;

  const deliverDue = async () => {
    const { rows } = await pool.query<{ ticket_id: string; outcome: Outcome }>(
      `SELECT ticket_id, outcome FROM gateway_charges
       WHERE delivered_at IS NULL AND respond_at <= now() ORDER BY respond_at LIMIT 200`,
    );
    for (const { ticket_id, outcome } of rows) {
      await applyGatewayResponse(pool, ticket_id, outcome).catch((error) => log.error(error, `resposta de ${ticket_id} falhou`));
    }
  };
  const loop = async () => {
    await deliverDue().catch((error) => log.error(error, 'entrega do gateway falhou; nova tentativa em seguida'));
    if (!stopped) timer = setTimeout(() => (running = loop()), POLL_MS);
  };

  let running = loop();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
