import type { FastifyReply, FastifyRequest } from 'fastify';
import { Html, html } from './html.ts';

const CSS = `
:root{color-scheme:light;font:16px/1.5 system-ui,sans-serif}
body{margin:0;background:#f6f5f2;color:#1d1d1b}
header{background:#1d1d1b;color:#fff}
header nav,main{max-width:52rem;margin:auto;padding:1rem}
header nav{display:flex;gap:1rem;align-items:center;flex-wrap:wrap}
header a{color:#fff}header .brand{font-weight:700;margin-right:auto;text-decoration:none}
header form{margin:0}
section,article{background:#fff;border:1px solid #dcd9d2;border-radius:8px;padding:1rem;margin:1rem 0}
label{display:block;margin:.6rem 0}
input:not([type=checkbox]){display:block;width:100%;max-width:24rem;box-sizing:border-box;padding:.5rem;font:inherit}
button{padding:.5rem 1rem;font:inherit;cursor:pointer}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.4rem;border-bottom:1px solid #dcd9d2}
dl.numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:1rem;margin:0}
dt{color:#5d5a52}dd{margin:0;font-size:1.4rem;font-weight:600}
.error{color:#a3150c;font-weight:600}.notice{font-weight:600}
`;

/** Página completa, com a navegação conforme quem está logado. */
export function page(req: FastifyRequest, title: string, body: Html): Html {
  const user = req.user;
  return html`<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Catraca</title><style>${new Html(CSS)}</style></head>
<body><header><nav><a class="brand" href="/">Catraca</a>
${user?.role === 'participant' && html`<a href="/meus-ingressos">Meus ingressos</a>`}
${user?.role === 'organizer' && html`<a href="/organizador">Meus eventos</a>`}
${user
    ? html`<span>${user.name}</span><form method="post" action="/sair"><button>Sair</button></form>`
    : html`<a href="/entrar">Entrar</a><a href="/cadastro">Criar conta</a>`}
</nav></header><main><h1>${title}</h1>
${body}
</main></body></html>`;
}

export function send(reply: FastifyReply, content: Html, status = 200) {
  return reply.code(status).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(content.value);
}

export const errorText = (message?: string | null) => message && html`<p class="error" role="alert">${message}</p>`;

/** Interrompe a rota com uma página de erro. */
export class HttpError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const notFound = () => new HttpError(404, 'Página não encontrada');
