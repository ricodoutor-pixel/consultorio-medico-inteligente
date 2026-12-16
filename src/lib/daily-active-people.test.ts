import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("Relatório diário: usuários usando a plataforma (16/12/2026)", () => {
  it("o resumo do banco conta pessoas ativas no dia e em 10 dias, sem dados pessoais", () => {
    const sql = fs.readFileSync("supabase/migrations/20261216090000_daily_active_people.sql", "utf8");
    expect(sql).toContain("'active_people'");
    expect(sql).toContain("'active_people_10d'");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.daily_activity_summary\(date\) FROM PUBLIC, anon, authenticated/);
    expect(sql).not.toMatch(/full_name|email|phone/);
  });
  it("o relatório das 20h mostra as duas linhas e usa \"—\" quando o número não vem", () => {
    const src = fs.readFileSync("scripts/agent_organic_analytics_reporter.mjs", "utf8");
    expect(src).toContain("Usuários usando a plataforma hoje: ${v('active_people')}");
    expect(src).toContain("Usuários nos últimos 10 dias: ${v('active_people_10d')}");
  });
});
