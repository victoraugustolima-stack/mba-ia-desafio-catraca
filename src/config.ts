export type Config = {
  port: number;
  databaseUrl: string;
  partnerApiKey: string;
  /** 1 = atrasos do brief. Menor que 1 encurta a espera em testes. */
  gatewayDelayScale: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não definida');
  const gatewayDelayScale = Number(env.GATEWAY_DELAY_SCALE ?? 1);
  if (!Number.isFinite(gatewayDelayScale) || gatewayDelayScale < 0) {
    throw new Error('GATEWAY_DELAY_SCALE precisa ser um número maior ou igual a zero');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl,
    partnerApiKey: env.PARTNER_API_KEY || 'catraca-parceiro-local',
    gatewayDelayScale,
  };
}
