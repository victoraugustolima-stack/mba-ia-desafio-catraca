import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateTimeInput, parseLocalDateTime, toIso } from '../src/lib/dates.ts';
import { html } from '../src/lib/html.ts';
import { formatPrice, parsePriceCents, priceInput } from '../src/lib/money.ts';

test('preço em reais vira centavos exatos', () => {
  const cases: [string, number | null][] = [
    ['100', 10000], ['100,00', 10000], ['100.00', 10000], ['1.500,00', 150000], ['1.500', 150000], ['0,5', 50], ['19,99', 1999],
    ['0', 0], ['-10', null], ['abc', null], ['1,234', null], ['1e3', null], ['', null],
  ];
  for (const [text, cents] of cases) assert.equal(parsePriceCents(text), cents, text);
  assert.equal(formatPrice(35000), 'R$ 350,00');
  assert.equal(formatPrice(150000), 'R$ 1.500,00');
  assert.equal(formatPrice(0), 'R$ 0,00');
  assert.equal(parsePriceCents(priceInput(123456)), 123456);
});

test('data do formulário é lida em São Paulo e rejeita dia inexistente', () => {
  const date = parseLocalDateTime('2026-12-05T21:00')!;
  assert.equal(date.toISOString(), '2026-12-06T00:00:00.000Z');
  assert.equal(toIso(date), '2026-12-05T21:00:00-03:00');
  assert.equal(dateTimeInput(date), '2026-12-05T21:00');
  for (const bad of ['', '2026-02-31T10:00', '2026-13-01T10:00', '2026-12-05', 'amanhã']) assert.equal(parseLocalDateTime(bad), null, bad);
});

test('o template escapa tudo que não é Html', () => {
  assert.equal(html`<b title="${'"x"'}">${'<script>'}${[html`<i>ok</i>`]}${null}${false}${0}</b>`.value, '<b title="&quot;x&quot;">&lt;script&gt;<i>ok</i>0</b>');
});
