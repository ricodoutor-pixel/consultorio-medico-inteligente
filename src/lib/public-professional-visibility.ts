type PublicIdentity = {
  id?: string;
  name?: string | null;
  full_name?: string | null;
  crm?: string | null;
  crm_state?: string | null;
};

// Explicit withdrawals apply only to public discovery, never medical records.
const withdrawals = [
  { id: "med-leuma-netta", name: "leuma leao netta", number: "85182", state: "MG" },
  { id: "med-ana-paula", name: "ana paula ferreira lima", number: "36942", state: "PR" },
  // Paused from the doctor showcase; Dr. Edilson stays only on Orientação Técnica.
  { id: "med-0", name: "edilson bezerra", number: "", state: "" },
  { id: "med-0", name: "edilson bezerra da silva", number: "", state: "" },
  { id: "mock-olivia", name: "olivia zimeri", number: "", state: "" },
  // Paused at the doctor’s own request (2026-11-16); remove this line to publish the card again.
  { id: "med-victor-fonseca", name: "victor henrique bueno da fonseca", number: "206873", state: "SP" },
  // Paused at the doctor’s own request (2026-11-19); remove this line to publish the card again.
  { id: "med-gustavo-nobre", name: "gustavo nobre damiani pereira", number: "35632", state: "PR" },
  // 03/12/2026 — critério do Dr. Edilson: só "aprovado" no painel do admin aparece em qualquer divulgação
  // (vitrine, sitemap, robô, chats, Orientação). Aguardando aprovação; remova a linha quando aprovar.
  { id: "med-caio-bonfa", name: "caio victor lopes bonfa", number: "222711", state: "SP" },
  { id: "med-alessandra-adami", name: "alessandra adami", number: "184252", state: "SP" },
  { id: "nutri-stella-martinelli", name: "stella martinelli fonseca", number: "", state: "" },
  { id: "fisio-lucas-ferreira", name: "lucas ferreira", number: "", state: "" },
  { id: "med-adeonis-oliveira", name: "adeonis oliveira lima", number: "9060", state: "SE" },
  { id: "med-alexandre-stramandinoli", name: "alexandre stramandinoli correa da silva", number: "17266", state: "PB" },
  { id: "med-guilherme-campos", name: "guilherme campos silva", number: "49694", state: "PR" },
  { id: "med-gustavo-simoes", name: "gustavo simoes llivi ibanez", number: "7684", state: "RO" },
  { id: "med-jose-roberto", name: "jose roberto silva coutinho", number: "", state: "" },
  { id: "med-marianna", name: "marianna coimbra arzamendia", number: "12110", state: "MS" },
  { id: "med-angela-beatriz", name: "angela beatriz mercado acevedo", number: "", state: "" },
  { id: "med-eduardo-correa", name: "eduardo migueis correa", number: "19333", state: "SP" },
  // Supervisora técnica da Orientação (continua citada como supervisora); cartão de médica aguarda aprovação.
  { id: "mock-suelen", name: "suelen naves rodrigues", number: "49354", state: "PR" },
  { id: "db-frederico-menezes", name: "frederico menezes", number: "54892", state: "" },
  { id: "db-divina", name: "divina eterna damacena", number: "", state: "" },
  { id: "db-silmara", name: "silmara fernanda ayres kamla", number: "", state: "" },
  { id: "db-luiz-henrique-tavares", name: "luiz henrique merlugo tavares", number: "", state: "" },
  // Dr. Albert Tenório: fica a conta da PB (CRM 16118); a conta da PE (34660) sai da divulgação, sem apagar.
  { id: "db-albert-pe", name: "__somente-pelo-crm-pe__", number: "34660", state: "PE" },
];

export function isPublicProfessionalVisible(identity: PublicIdentity): boolean {
  const name = (identity.name || identity.full_name || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/^(?:(?:dra|dr|profa|prof)\.?\s+)+/, "")
    .trim().replace(/\s+/g, " ");
  const registration = identity.crm || "";
  const number = registration.match(/\d[\d.]*/)?.[0].replace(/\D/g, "") || "";
  const state = (identity.crm_state || registration.match(/(?:\/|\s-\s)\s*([a-z]{2})\b/i)?.[1] || "").toUpperCase();
  return !withdrawals.some((entry) =>
    identity.id === entry.id || name === entry.name ||
    (!!entry.number && number === entry.number && state === entry.state),
  );
}