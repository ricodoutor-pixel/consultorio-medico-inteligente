import { describe, expect, it } from "vitest";
import { matchesCitationTopic, matchesRequestedEvidence } from "../../supabase/functions/_shared/citation-relevance";
import { normalizeReportAddress } from "../../supabase/functions/_shared/orientation-report-language";
import { formatCheckedAtPtBR, type PubMedArticle } from "../../supabase/functions/_shared/pubmed-live";
import {
  applyCitationVerification,
  type PmidLookup,
} from "../../supabase/functions/_shared/pmid-verify";

const question = "Quais ensaios clínicos randomizados avaliaram canabidiol em transtorno de ansiedade?";

describe("orientation test 6", () => {
  it("não presume gênero na recomendação de hidratação", () => {
    expect(normalizeReportAddress("Mantenha-se hidratada.")).toBe("Mantenha uma boa hidratação.");
    expect(normalizeReportAddress("Mantenha-se hidratado.")).toBe("Mantenha uma boa hidratação.");
    expect(normalizeReportAddress("Mantenha uma boa hidratação.")).toBe("Mantenha uma boa hidratação.");
  });
  it("requires both cannabidiol and anxiety, not just one keyword", () => {
    expect(matchesCitationTopic({ title: "Cannabidiol for pain", abstract: "" }, question)).toBe(false);
    expect(matchesCitationTopic({ title: "Anxiety after trauma", abstract: "" }, question)).toBe(false);
    expect(matchesCitationTopic({ title: "Cannabidiol", abstract: "Anxiolytic effects in anxiety" }, question)).toBe(true);
  });

  it("requires randomized trial publication type rather than inferring it from a review", () => {
    const article = { title: "CBD and anxiety", abstract: "Review of randomized trials" };
    expect(matchesRequestedEvidence({ ...article, publicationTypes: ["Review"] }, question)).toBe(false);
    expect(matchesRequestedEvidence({ ...article, publicationTypes: ["Randomized Controlled Trial"] }, question)).toBe(true);
  });

  it("normalizes the reported malformed physician question without compounded articles", () => {
    expect(normalizeReportAddress("Quais alternativas terapêuticas seguras o você/a você recomenda?"))
      .toBe("Quais alternativas terapêuticas seguras você recomenda?");
    expect(normalizeReportAddress("O senhor(a) recomenda? O senhor/a senhora recomenda?"))
      .toBe("você recomenda? você recomenda?");
  });

  it("Item 4: does NOT eat letter o from words ending in ão before você (coagulação, atenção)", () => {
    expect(normalizeReportAddress("Caso ocorra alteração de coagulação você orienta a suspensão?"))
      .toBe("Caso ocorra alteração de coagulação você orienta a suspensão?");
    expect(normalizeReportAddress("Com muita atenção você avalia o caso."))
      .toBe("Com muita atenção você avalia o caso.");
    expect(normalizeReportAddress("Nesta condição você recomenda o retorno."))
      .toBe("Nesta condição você recomenda o retorno.");
  });

  it("Item 4 safeguard: separates any accidentally welded letter to você", () => {
    expect(normalizeReportAddress("alteração de coagulaçãvocê orienta"))
      .toBe("alteração de coagulaçã você orienta");
  });

  it("Item 2: formatCheckedAtPtBR formats date in São Paulo timezone without T or Z", () => {
    const formatted = formatCheckedAtPtBR(new Date("2026-11-09T14:19:34.124Z"));
    expect(formatted).toContain("09/11/2026");
    expect(formatted).toContain("(horário de São Paulo)");
    expect(formatted).not.toContain("T");
    expect(formatted).not.toContain("Z");
  });

  it("Item 2: applyCitationVerification cleans dangling intro, never invents population/outcome, adds TAG notice", () => {
    const sampleArticle: PubMedArticle = {
      pmid: "21307846",
      title: "Cannabidiol in Social Anxiety Disorder",
      authors: "Crippa JA, et al.",
      firstAuthor: "Crippa JA",
      journal: "J Psychopharmacol",
      year: 2011,
      url: "https://pubmed.ncbi.nlm.nih.gov/21307846/",
      doi: null,
      abstract: "Patients with social anxiety disorder were evaluated with VAMS.",
      publicationTypes: ["Randomized Controlled Trial"],
    };
    const lookup: PmidLookup = {
      status: "ok",
      found: new Map([["21307846", sampleArticle]]),
      missing: [],
    };
    const modelOutput = "Sobre os estudos avaliados, destaco os seguintes ensaios:\n\nEstudo de Crippa PMID 21307846 avaliou CBD.";
    const result = applyCitationVerification(modelOutput, lookup, new Set(), question);

    // Never leave a dangling promise without a list
    expect(result).not.toContain("destaco os seguintes ensaios:");
    // Contains PubMed citation with title, author, year and URL
    expect(result).toContain("PMID 21307846");
    expect(result).not.toMatch(/População e desfecho|população:|desfecho primário/i);
    // Contains Generalized Anxiety Disorder (TAG) clinical notice
    expect(result).toContain("nenhum destes ensaios clínicos é específico de Transtorno de Ansiedade Generalizada (TAG)");
  });
});

const article = (pmid: string, title: string, abstract = ""): PubMedArticle => ({
  pmid, title, abstract, authors: "Autor A, Autor B", firstAuthor: "Autor A", journal: "J Test", year: 2020,
  url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`, doi: null, publicationTypes: [],
});

describe("insônia e cannabis: referências só da busca real e do tema", () => {
  const insomnia = "insônia e cannabis";
  const methanol = article("1", "Formate assay in body fluids: application in methanol poisoning.");
  const offTopic = article("37976834", "Outcomes of hip fracture surgery in older adults.");
  const sleepCbd = article("38166542", "Cannabinoids for insomnia: a randomized trial", "Sleep quality improved with cannabidiol.");
  const lookup: PmidLookup = {
    status: "ok",
    found: new Map([["1", methanol], ["37976834", offTopic], ["38166542", sleepCbd]]),
    missing: [],
  };
  const model = "Cannabis pode ajudar no sono.\n\nVeja PMID 1, PMID 37976834 e PMID 38166542.";

  it("requires both sleep and cannabinoid content", () => {
    expect(matchesCitationTopic(methanol, insomnia)).toBe(false);
    expect(matchesCitationTopic(offTopic, insomnia)).toBe(false);
    expect(matchesCitationTopic(article("9", "Sleep hygiene in adults"), insomnia)).toBe(false);
    expect(matchesCitationTopic(article("8", "Cannabis use in adolescents"), insomnia)).toBe(false);
    expect(matchesCitationTopic(sleepCbd, insomnia)).toBe(true);
  });

  it("lists only the on-topic study that the search retrieved", () => {
    const out = applyCitationVerification(model, lookup, new Set(), insomnia, new Set(["38166542"]));
    expect(out).toContain("PMID 38166542");
    expect(out).not.toMatch(/PMID 1\b|methanol|37976834|hip fracture/);
    expect(out).not.toMatch(/População e desfecho/i);
  });

  it("shows no block when the cited PMIDs did not come from this search", () => {
    const out = applyCitationVerification(model, lookup, new Set(), insomnia, new Set());
    expect(out).not.toContain("📚 Referências");
    expect(out).not.toMatch(/38166542|methanol/);
  });
});
