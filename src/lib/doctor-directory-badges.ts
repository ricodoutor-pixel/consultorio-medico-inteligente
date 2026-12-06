export type DirectoryBadge = "premium" | "vip" | null;

export interface DirectoryFacts {
  badge?: string | null;
  directory_rank?: number;
  paid_until?: string | null;
  registration_complete?: boolean;
  documents_count?: number;
}

export function directoryBadge(facts?: DirectoryFacts, now = Date.now()): DirectoryBadge {
  if (facts && "badge" in facts) return facts.badge === "premium" || facts.badge === "vip" ? facts.badge : null;
  if (facts?.paid_until && Date.parse(facts.paid_until) > now) return "premium";
  return facts?.registration_complete === true ? "vip" : null;
}

export function compareDirectoryDoctors(
  a: { name: string; directoryBadge?: DirectoryBadge; documentsCount?: number; directoryRank?: number; online?: boolean },
  b: { name: string; directoryBadge?: DirectoryBadge; documentsCount?: number; directoryRank?: number; online?: boolean },
): number {
  const rank = (d: { directoryBadge?: DirectoryBadge; online?: boolean }) => {
    if (d.directoryBadge === "premium") return 0; // Assinantes sempre primeiro
    if (d.online === true) return 1;              // Online (botão ON no consultório) sobe imediatamente para 1º depois dos assinantes
    if (d.directoryBadge === "vip") return 2;     // VIP offline volta à posição normal
    return 3;                                     // Demais offline na posição normal
  };
  const tierDiff = rank(a) - rank(b);
  if (tierDiff !== 0) return tierDiff;

  if (a.online === true && b.online === true && a.directoryBadge !== b.directoryBadge) {
    return (a.directoryBadge === "vip" ? 0 : 1) - (b.directoryBadge === "vip" ? 0 : 1);
  }

  return (a.directoryRank != null || b.directoryRank != null
      ? (a.directoryRank ?? Number.MAX_SAFE_INTEGER) - (b.directoryRank ?? Number.MAX_SAFE_INTEGER)
      : (b.documentsCount ?? 0) - (a.documentsCount ?? 0))
    || a.name.localeCompare(b.name, "pt-BR");
}