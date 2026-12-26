import { html } from '../../lib/html.ts';

/** Seção da página de gestão. A caixa obrigatória faz o papel de confirmação, sem JavaScript. */
export const cancelSection = (manageUrl: string) => html`<section><h2>Cancelar evento</h2>
<p>O cancelamento é irreversível: as vendas param, os ingressos confirmados são estornados e os pendentes, cancelados.</p>
<form method="post" action="${manageUrl}/cancelar">
<label><input type="checkbox" name="confirmo" required> Entendo que não dá para desfazer</label>
<button>Cancelar evento</button></form></section>`;
