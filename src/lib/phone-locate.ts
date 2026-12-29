import { rpc, rpcFailure } from "@/lib/rpc";

/** Um ponto do trajeto: há quantos segundos, latitude e longitude. */
export type Step = [age: number, lat: number, lon: number];

/** Um celular que o dono pôs na conta (supabase/migrations/20261229120000_phone_locate.sql). */
export interface TrackedPhone {
  id: string;
  name: string;
  /** Segundos desde a última notícia. */
  seen: number;
  /** Desligada no próprio celular. */
  off: boolean;
  battery: number | null;
  /** O pedido para tocar ainda não chegou lá. */
  ringing: boolean;
  /** A última posição conhecida, com o raio de erro em metros. */
  last: [...place: Step, accuracy: number] | null;
  /** As últimas 24 horas, do mais antigo ao mais novo. */
  route: Step[];
  /** Do mais novo ao mais antigo. Andares nulos: o celular não tem o sensor. */
  days: { day: string; steps: number; floors: number | null }[];
}

/** Uma recusa vem em `error`; sem rede, "offline". */
export async function locate<T extends object = object>(what: "view" | "ring" | "forget", args?: Record<string, unknown>): Promise<Partial<T> & { error?: string }> {
  try {
    return await rpc(`phone_locate_${what}`, args);
  } catch (error) {
    return { error: rpcFailure(error) } as Partial<T> & { error: string };
  }
}

/** "agora", "há 5 minutos", "há 3 horas", "há 2 dias". */
export function ago(seconds: number): string {
  const [amount, unit] = seconds < 60 ? [0, ""] : seconds < 3_600 ? [seconds / 60, "minuto"] : seconds < 172_800 ? [seconds / 3_600, "hora"] : [seconds / 86_400, "dia"];
  const whole = Math.floor(amount);
  return whole === 0 ? "agora" : `há ${whole} ${unit}${whole === 1 ? "" : "s"}`;
}

/** Metros ou quilômetros, como se fala. */
export const far = (meters: number) => meters < 1_000 ? `${Math.round(meters)} m` : `${(meters / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;

const radians = (degrees: number) => degrees * Math.PI / 180;

function between([, lat1, lon1]: Step, [, lat2, lon2]: Step): number {
  const half = Math.sin(radians(lat2 - lat1) / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(radians(lon2 - lon1) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(half));
}

/** Metros percorridos. Parado, a posição treme alguns metros a cada medida: passo menor que [JITTER_M] não soma. */
export function travelled(route: Step[]): number {
  let total = 0;
  let from = route[0];
  for (const step of route) {
    const moved = between(from, step);
    if (moved < JITTER_M) continue;
    total += moved;
    from = step;
  }
  return total;
}
const JITTER_M = 40;
