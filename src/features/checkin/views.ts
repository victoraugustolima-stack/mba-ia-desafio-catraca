import { html } from '../../lib/html.ts';

/** Seção da página de gestão. O campo continua em evento cancelado: vale a lista completa de R10. */
export const checkInSection = (eventId: string, message?: string) => html`<section><h2>Check-in</h2>
${message && html`<p class="notice" role="status">${message}</p>`}
<form method="post" action="/organizador/eventos/${eventId}/checkin">
<label>Código do ingresso <input name="codigo" autocomplete="off" autocapitalize="characters" required></label>
<button>Fazer check-in</button></form></section>`;
