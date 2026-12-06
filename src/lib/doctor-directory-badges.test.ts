import { describe, it, expect } from "vitest";
import { directoryBadge, compareDirectoryDoctors } from "./doctor-directory-badges";

describe("directory badges", () => {
  const now = Date.parse("2026-11-17T04:08:00Z");
  it("Premium requires a paid term still in force", () => {
    expect(directoryBadge({ paid_until: "2026-12-08T00:00:00Z" }, now)).toBe("premium");
    expect(directoryBadge({ paid_until: "2026-11-05T00:00:00Z" }, now)).toBe(null);
    expect(directoryBadge(undefined, now)).toBe(null);
  });
  it("VIP requires complete registration, not just attachments or a name", () => {
    expect(directoryBadge({ registration_complete: true }, now)).toBe("vip");
    expect(directoryBadge({ registration_complete: false, documents_count: 20 }, now)).toBe(null);
  });
  it("Premium precedes VIP, then others by attachments without pinned names", () => {
    const doctors = [
      { name: "Victor Fonseca", documentsCount: 1 },
      { name: "Normal", documentsCount: 4 },
      { name: "VIP", directoryBadge: "vip" as const, documentsCount: 8 },
      { name: "Premium", directoryBadge: "premium" as const, documentsCount: 2 },
    ];
    expect(doctors.sort(compareDirectoryDoctors).map(d => d.name)).toEqual(["Premium", "VIP", "Normal", "Victor Fonseca"]);
  });
  it("attachments order doctors within each badge category", () => {
    expect(compareDirectoryDoctors({name:"A", directoryBadge:"premium", documentsCount:2}, {name:"B", directoryBadge:"premium", documentsCount:5})).toBeGreaterThan(0);
  });
  it("uses the server's public badge without inventing expiration dates", () => {
    expect(directoryBadge({ badge: "premium" }, now)).toBe("premium");
    expect(directoryBadge({ badge: null }, now)).toBe(null);
  });
  it("keeps server ordering without exposing private attachment counts", () => {
    expect(compareDirectoryDoctors({ name: "A", directoryBadge: null, directoryRank: 3 }, { name: "B", directoryBadge: null, directoryRank: 2 })).toBeGreaterThan(0);
  });
  it("promotes any online doctor immediately after subscribers and restores original position when offline", () => {
    const base = [
      { name: "Assinante", directoryBadge: "premium" as const, directoryRank: 1, online: false },
      { name: "VIP Offline", directoryBadge: "vip" as const, directoryRank: 2, online: false },
      { name: "Normal Topo", directoryBadge: null, directoryRank: 3, online: false },
      { name: "Ultimo da Fila", directoryBadge: null, directoryRank: 34, online: false },
    ];

    // Todos offline: ordem original
    expect([...base].sort(compareDirectoryDoctors).map((d) => d.name)).toEqual([
      "Assinante",
      "VIP Offline",
      "Normal Topo",
      "Ultimo da Fila",
    ]);

    // Último da fila fica online: sobe imediatamente para 1º depois dos assinantes
    const withOnline = base.map((d) => (d.name === "Ultimo da Fila" ? { ...d, online: true } : d));
    expect([...withOnline].sort(compareDirectoryDoctors).map((d) => d.name)).toEqual([
      "Assinante",
      "Ultimo da Fila",
      "VIP Offline",
      "Normal Topo",
    ]);

    // Ficou offline novamente: retorna exatamente à sua posição original
    const backOffline = withOnline.map((d) => (d.name === "Ultimo da Fila" ? { ...d, online: false } : d));
    expect([...backOffline].sort(compareDirectoryDoctors).map((d) => d.name)).toEqual([
      "Assinante",
      "VIP Offline",
      "Normal Topo",
      "Ultimo da Fila",
    ]);
  });
});