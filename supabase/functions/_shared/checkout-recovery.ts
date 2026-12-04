const MINUTE = 60_000;
export { isPhoneOptedOut, normalizeOptOutJid, normalizePhone } from "./whatsapp-suppression.ts";

export function checkoutRecoveryDue(updatedAt: string, now: Date): boolean {
  const updated = Date.parse(updatedAt);
  if (!Number.isFinite(updated)) return false;
  const age = now.getTime() - updated;
  return age >= 45 * MINUTE && age <= 90 * MINUTE;
}

export function withinRecoveryWindow(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .find((part) => part.type === "hour")?.value,
  );
  return Number.isInteger(hour) && hour >= 8 && hour < 20;
}

export function checkoutRecoveryMessage(): string {
  return "Olá, notamos que você tentou acessar nossa plataforma recentemente. Precisa de algum suporte técnico com o seu pedido? Se precisar de ajuda, acesse nossa central oficial: https://plantayraiz.com.br/suporte. Para não receber mais mensagens, responda SAIR.";
}
