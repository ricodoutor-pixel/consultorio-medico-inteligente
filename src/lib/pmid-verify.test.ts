import { describe, it, expect } from "vitest";
import { extractPmids, applyCitationVerification, buildPatientPmidBlock, type PmidLookup } from "../../supabase/functions/_shared/pmid-verify";

const roberts = { pmid: "35112940", title: "Trauma Symptom Inventory in forensic evaluations.", authors: "Roberts JM, Other A", firstAuthor: "Roberts JM", journal: "J Pers Assess", year: 2022, url: "https://pubmed.ncbi.nlm.nih.gov/35112940/", doi: null, abstract: "", publicationTypes: [] };
const ok: PmidLookup = { status: "ok", found: new Map([["35112940", roberts]]), missing: ["99999999"] };

describe("PMID verification", () => {
  it("extracts PMIDs from text and links", () => {
    expect(extractPmids("confira o PMID 35112940 e pubmed.ncbi.nlm.nih.gov/29307505/")).toEqual(["35112940", "29307505"]);
  });
  it("uses real record metadata, not the model's invented author", () => {
    const out = applyCitationVerification("Berger M [Biblioteca interna] PMID 35112940 mostrou...", ok, new Set());
    expect(out).toContain("Roberts JM");
    expect(out).toContain("J Pers Assess, 2022");
    expect(out).toContain("PMID 35112940 [PubMed]");
    expect(out).not.toContain("[Biblioteca interna]");
    expect(out).not.toContain("Berger");
  });
  it("labels Biblioteca interna only when the PMID is in the library", () => {
    expect(applyCitationVerification("PMID 35112940", ok, new Set(["35112940"]))).toContain("[Biblioteca interna]");
  });
  it("omits nonexistent PMID and shows no references block", () => {
    const out = applyCitationVerification("Texto.\n\nPMID 99999999 mostrou...", ok, new Set());
    expect(out).not.toContain("99999999");
    expect(out).not.toContain("📚 Referências");
  });
  it("warns instead of inventing when PubMed is down", () => {
    const out = applyCitationVerification("Segundo o PubMed, PMID 35112940...", { status: "unavailable", found: new Map(), missing: [] }, new Set());
    expect(out).toContain("Não consegui conferir agora");
    expect(out).not.toMatch(/segundo o pubmed/i);
    expect(out).not.toContain("35112940");
    expect(out).not.toContain("📚 Referências");
  });
  it("patient-requested PMID block says it does not exist / could not check", () => {
    expect(buildPatientPmidBlock(ok, ["99999999"])).toContain("NÃO EXISTE");
    expect(buildPatientPmidBlock({ status: "unavailable", found: new Map(), missing: [] }, ["1"])).toContain("não consegui conferir");
  });
  it("discards the entire contradictory multiline paragraph before returning metadata", () => {
    const out = applyCitationVerification("Sobre os registros:\n\nEstudo piloto aberto de Berger et al. (2022)\nlink confirmado: https://pubmed.ncbi.nlm.nih.gov/35112940/\nO estudo demonstrou benefício.\n\nConverse com seu médico.", ok, new Set());
    expect(out).not.toMatch(/Berger|piloto|demonstrou benefício|link confirmado/);
    expect(out).toContain("Roberts JM");
    expect(out).toContain("Converse com seu médico.");
  });
  it("never presents forensic PMID 35112940 as evidence for CBD anxiety", () => {
    const out = applyCitationVerification("Berger et al. PMID 35112940 comprova eficácia do CBD.", ok, new Set(["35112940"]), "Quais ensaios clínicos randomizados avaliaram canabidiol em transtorno de ansiedade?");
    expect(out).not.toMatch(/35112940|Roberts|Biblioteca interna|Berger|eficácia/);
    expect(out).toContain("Não encontrei ensaio randomizado");
  });
});
