import { html } from '../../lib/html.ts';
import { formatPrice } from '../../lib/money.ts';
import type { Panel } from './panel.ts';

/** Seção da página de gestão, com os rótulos do brief. */
export function panelSection(panel: Panel) {
  const numbers: [string, string | number][] = [
    ['Confirmados', panel.confirmed],
    ['Pendentes', panel.pending],
    ['Check-ins', panel.checkedIn],
    ['Vagas disponíveis', panel.available],
    ['Receita', formatPrice(panel.revenueCents)],
    ['Estornados', panel.refunded],
  ];
  return html`<section><h2>Painel</h2><dl class="numbers">
${numbers.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}
</dl></section>`;
}
