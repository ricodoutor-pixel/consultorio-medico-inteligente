type Store = { from(table: string): any };

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return /^\d{10,15}$/.test(digits) ? digits : "";
}

export function normalizeOptOutJid(jid: string): string {
  const localPart = jid.split("@", 1)[0].split(":", 1)[0];
  return normalizePhone(localPart);
}

export function isPhoneOptedOut(phone: string, jids: readonly string[]): boolean {
  const normalizedPhone = normalizePhone(phone);
  return Boolean(normalizedPhone && jids.some((jid) => normalizeOptOutJid(jid) === normalizedPhone));
}

export async function listWhatsAppOptOutJids(sb: Store): Promise<string[]> {
  const pageSize = 1000;
  const jids: string[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await sb
      .from("whatsapp_optouts")
      .select("jid_normalizado")
      .order("jid_normalizado")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("whatsapp_optouts_lookup_failed");

    jids.push(...(data ?? []).map((row: { jid_normalizado: string }) => row.jid_normalizado));
    if (!data || data.length < pageSize) return jids;
  }
}
