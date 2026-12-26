import type { FastifyRequest } from 'fastify';
import { dateTimeInput, formatDateTime } from '../../lib/dates.ts';
import { html, type Html } from '../../lib/html.ts';
import { errorText, page } from '../../lib/layout.ts';
import { formatPrice, priceInput } from '../../lib/money.ts';
import { cancelSection } from '../cancellation/views.ts';
import { checkInSection } from '../checkin/views.ts';
import type { Panel } from '../dashboard/panel.ts';
import { panelSection } from '../dashboard/views.ts';
import type { EventOnSale } from '../purchases/seats.ts';
import type { Event, EventForm } from './model.ts';

export const EVENT_STATUS_LABELS = { draft: 'Rascunho', published: 'Publicado', cancelled: 'Cancelado' } as const;

const EMPTY_FORM: EventForm = { nome: '', inicio: '', local: '', lotacao: '', preco: '' };

const eventToForm = (event: Event): EventForm => ({
  nome: event.name,
  inicio: dateTimeInput(event.starts_at),
  local: event.venue,
  lotacao: String(event.capacity),
  preco: priceInput(event.price_cents),
});

const details = (event: Event) =>
  html`<p>${formatDateTime(event.starts_at)} · ${event.venue} · ${formatPrice(event.price_cents)}</p>`;

const eventForm = (action: string, button: string, form: EventForm, errors: string[]) => html`
${errors.map((e) => errorText(e))}
<form method="post" action="${action}" novalidate>
<label>Nome <input name="nome" value="${form.nome}" required></label>
<label>Data e hora de início <input name="inicio" type="datetime-local" value="${form.inicio}" required></label>
<label>Local <input name="local" value="${form.local}" required></label>
<label>Lotação <input name="lotacao" type="number" min="1" step="1" value="${form.lotacao}" required></label>
<label>Preço (R$) <input name="preco" inputmode="decimal" placeholder="100,00" value="${form.preco}" required></label>
<button>${button}</button></form>`;

export const showcasePage = (req: FastifyRequest, events: EventOnSale[]) =>
  page(
    req,
    'Eventos',
    events.length
      ? html`${events.map((e) => html`<article><h2><a href="/eventos/${e.id}">${e.name}</a></h2>${details(e)}${e.available === 0 && html`<p class="error">Ingressos esgotados</p>`}</article>`)}`
      : html`<p>Nenhum evento à venda.</p>`,
  );

/** Página pública. `purchase` é a seção de compra (F03). */
export const eventPage = (req: FastifyRequest, event: Event, purchase: Html) =>
  page(req, event.name, html`<section>${details(event)}${purchase}</section>`);

export const organizerPage = (req: FastifyRequest, events: Event[]) =>
  page(req, 'Meus eventos', html`<p><a href="/organizador/eventos/novo">Criar evento</a></p>
${events.length > 0 && html`<section><table><thead><tr><th>Evento</th><th>Início</th><th>Situação</th></tr></thead><tbody>
${events.map((e) => html`<tr><td><a href="/organizador/eventos/${e.id}">${e.name}</a></td><td>${formatDateTime(e.starts_at)}</td><td>${EVENT_STATUS_LABELS[e.status]}</td></tr>`)}
</tbody></table></section>`}`);

export const newEventPage = (req: FastifyRequest, form = EMPTY_FORM, errors: string[] = []) =>
  page(req, 'Criar evento', html`<section>${eventForm('/organizador/eventos', 'Criar rascunho', form, errors)}</section>`);

export type ManageView = {
  /** Formulário rejeitado: volta como foi digitado, com os erros. */
  form?: EventForm;
  errors?: string[];
  /** Resultado do check-in (F05). */
  checkInMessage?: string;
  /** Erro de uma ação que não é a edição (publicar, cancelar). */
  actionError?: string;
};

/** Página de gestão (R04). Cada feature acrescenta a própria seção. */
export function managePage(req: FastifyRequest, event: Event, panel: Panel, view: ManageView = {}) {
  const url = `/organizador/eventos/${event.id}`;
  return page(req, event.name, html`
<p>Situação: <strong>${EVENT_STATUS_LABELS[event.status]}</strong>${event.status === 'published' && html` · <a href="/eventos/${event.id}">Ver na vitrine</a>`}</p>
${errorText(view.actionError)}
${panelSection(panel)}
${event.status === 'draft' && html`<section><h2>Publicar</h2><form method="post" action="${url}/publicar"><button>Publicar evento</button></form></section>`}
${checkInSection(event.id, view.checkInMessage)}
${event.status === 'cancelled'
    ? html`<section><h2>Dados do evento</h2>${details(event)}<p>Lotação: ${event.capacity}</p></section>`
    : html`<section><h2>Editar evento</h2>${eventForm(url, 'Salvar alterações', view.form ?? eventToForm(event), view.errors ?? [])}</section>`}
${event.status === 'published' && cancelSection(url)}`);
}
