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
  // Owner-authorized pause from 2026-12-24; retain registration for 30 days (review 2027-01-23).
  // No automatic republication or deletion: permanent deletion needs the doctor's own request.
  { id: "med-ana-karoliny", name: "ana karoliny martins", number: "13942", state: "RN" },
  // Paused from the doctor showcase; Dr. Edilson stays only on Orientação Técnica.
  { id: "med-0", name: "edilson bezerra", number: "", state: "" },
  { id: "med-0", name: "edilson bezerra da silva", number: "", state: "" },
  { id: "mock-olivia", name: "olivia zimeri", number: "", state: "" },
  // Paused at the doctor’s own request (2026-11-16); remove this line to publish the card again.
  { id: "med-victor-fonseca", name: "victor henrique bueno da fonseca", number: "206873", state: "SP" },
  // Paused at the doctor’s own request (2026-11-19); remove this line to publish the card again.
  { id: "med-gustavo-nobre", name: "gustavo nobre damiani pereira", number: "35632", state: "PR" },
  // 06/12/2026 — Dr. Edilson: todo card pronto e conferido (print do conselho) volta à vitrine;
  // ficam fora só pausados, retirados e cadastros sem card conferido.
  // Supervisora técnica da Orientação (continua citada como supervisora); cartão de médica aguarda aprovação.
  { id: "mock-suelen", name: "suelen naves rodrigues", number: "49354", state: "PR" },
  { id: "db-frederico-menezes", name: "frederico menezes", number: "54892", state: "" },
  { id: "db-divina", name: "divina eterna damacena", number: "", state: "" },
  // Pré-cadastro duplicado antigo (18/10/2026) com CRM inexistente 61420/MG (anexos eram do Dr. Gustavo Nobre CRM 35632/PR).
  { id: "db-gustavo-pereira-dup", name: "gustavo pereira", number: "61420", state: "MG" },
  // Dr. Albert Tenório: fica a conta da PB (CRM 16118); a conta da PE (34660) sai da divulgação, sem apagar.
  { id: "db-albert-pe", name: "__somente-pelo-crm-pe__", number: "34660", state: "PE" },
  // Exclusão LGPD (art. 18) autorizada pelo proprietário em 2026-12-11.
  { id: "med-guilherme-campos", name: "guilherme campos silva", number: "49694", state: "PR" },
  { id: "med-guilherme-campos", name: "guilherme campos silva", number: "243856", state: "SP" },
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