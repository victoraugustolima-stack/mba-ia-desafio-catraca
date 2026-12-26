/** Lê um campo de formulário como texto; ausente, repetido ou de outro tipo vira ''. */
export function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === 'string' ? value.replaceAll('\0', '').trim() : '';
}

export const isEmail = (value: string) =>
  value.length <= 254 && /^[^\s@\p{Cc}]+@[^\s@.\p{Cc}]+(\.[^\s@.\p{Cc}]+)+$/u.test(value);
