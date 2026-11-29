// src/data/doctor-cfm-prints.ts
/**
 * Mapeamento oficial dos prints de CRM/CFM e documentos comprobatórios
 * salvos em public/cfm_prints/ e src/assets/cfm_prints/
 */
export const DOCTOR_CFM_PRINTS: Record<string, string> = {
  "2281": "/cfm_prints/cfmv-dr-leonardo-magalhaes.png",
  "02281": "/cfm_prints/cfmv-dr-leonardo-magalhaes.png",
  "ba-2281": "/cfm_prints/cfmv-dr-leonardo-magalhaes.png",
  "25238": "/cfm_prints/cro-dra-franceane-castanheira.jpg",
  "rs-25238": "/cfm_prints/cro-dra-franceane-castanheira.jpg",
  "11370": "/cfm_prints/cro-dra-isabella-araujo.jpg",
  "mt-11370": "/cfm_prints/cro-dra-isabella-araujo.jpg",
  "142840": "/cfm_prints/crp-peterson-tavares.png",
  "06142840": "/cfm_prints/crp-peterson-tavares.png",
  "06/142840": "/cfm_prints/crp-peterson-tavares.png",
  "17099": "/cfm_prints/cfm-dr-alexandre-castro.jpg",
  "pb-17099": "/cfm_prints/cfm-dr-alexandre-castro.jpg",
  "119072": "/cfm_prints/cfm-dr-geraldo-abreu.jpg",
  "mg-119072": "/cfm_prints/cfm-dr-geraldo-abreu.jpg",
  "184252": "/cfm_prints/cfm-dra-alessandra-adami.png",
  "222711": "/cfm_prints/cfm-dr-caio-bonfa.png",
  "11867": "/cfm_prints/cfo-dr-jorge-luiz.png",
  "pb-11867": "/cfm_prints/cfo-dr-jorge-luiz.png",
  "pb-cd-11867": "/cfm_prints/cfo-dr-jorge-luiz.png",
  "235755": "/cfm_prints/cfm-dr-anderson-mikalauskas.png",
  "3709": "/cfm_prints/cfm-dr-anderson-mikalauskas.png",
  "20984": "/cfm_prints/cfm-dra-veronica-silva.png",
  "22902": "/cfm_prints/cfm-dra-veronica-silva.png",
  "9727": "/cfm_prints/cfm-dra-edna-marlisia.png",
  "3227": "/cfm_prints/cfm-dra-edna-marlisia.png",
  "32584": "/cfm_prints/dr-jose-geraldo.png",
  "5460": "/cfm_prints/dr-daniel.png",
  "10346": "/cfm_prints/dr-daniel.png",
  "42912": "/cfm_prints/cfm-dr-joao-pedro.png",
  "5266864": "/cfm_prints/cfm-dr-jose-roberto.png",
  "520668646": "/cfm_prints/cfm-dr-jose-roberto.png",
  "5258084": "/cfm_prints/cfm-dra-angela-beatriz.png",
  "52580846": "/cfm_prints/cfm-dra-angela-beatriz.png",
  "35632": "/cfm_prints/cfm-dr-gustavo-nobre.png",
  "7684": "/cfm_prints/cfm-dr-gustavo-simoes.png",
  "34660": "/cfm_prints/cfm-dr-albert-machado.png",
  "16118": "/cfm_prints/cfm-dr-albert-machado.png",
  "49694": "/cfm_prints/cfm-dr-guilherme-campos.png",
  "216629": "/cfm_prints/cfm-dra-ingrid-chiullo.png",
  "17266": "/cfm_prints/cfm-dr-alexandre-stramandinoli.png",
  "9060": "/cfm_prints/cfm-dr-adeonis-oliveira.png",
  "44830": "/cfm_prints/cfm-dr-julio-sacomori.png",
  "11496": "/cfm_prints/cfm-luiz.png",
  "85182": "/cfm_prints/cfm-leuma.png",
  "12361": "/cfm_prints/cfm-barbara.png",
  "14828": "/cfm_prints/cfm-diego.png",
  "135012": "/cfm_prints/cfm-dra-mariana-alves.png",
  "1350129": "/cfm_prints/cfm-dra-mariana-alves.png",
  "135012-9": "/cfm_prints/cfm-dra-mariana-alves.png",
  "206873": "/cfm_prints/cfm-dr-victor-fonseca.png",
  "16301": "/cfm_prints/cfm-dr-sadi-menta.png",
  "98083": "/cfm_prints/cfm-dra-geovana-torres.png",
  "247790": "/cfm_prints/cfm-dra-geovana-torres.png",
  "190386": "/cfm_prints/cfm-dra-grace-conceicao.png",
  "190.386": "/cfm_prints/cfm-dra-grace-conceicao.png",
  "10372": "/cfm_prints/cfm-dra-grace-conceicao.png",
  "21907": "/cfm_prints/cfm-dr-otavio-bassete.png",
  "75492": "/cfm_prints/cfm-dr-breno-boueri.png",
  "58169": "/cfm_prints/cfm-dr-milton-urban.png",
  "26470": "/cfm_prints/cfm-dra-raissa-chagas.png",
  "13942": "/cfm_prints/cfm-dra-ana-karoliny.png",
  "6871": "/cfm_prints/cfmv-dr-arthur-barretto.png",
  "06871": "/cfm_prints/cfmv-dr-arthur-barretto.png",
  "sp-6871": "/cfm_prints/cfmv-dr-arthur-barretto.png",
  "13542": "/cfm_prints/cfmv-dra-rafaella-soletti.png",
  "sc-13542": "/cfm_prints/cfmv-dra-rafaella-soletti.png",
  "38430": "/cfm_prints/cfm-dr-amir-ali.png",
  "sc-38430": "/cfm_prints/cfm-dr-amir-ali.png",
  "57711": "/cfm_prints/cfm-dr-amir-ali.png",
  "pr-57711": "/cfm_prints/cfm-dr-amir-ali.png",
  "31192": "/cfm_prints/cfm-dra-geisell-torres.png",
  "ba-31192": "/cfm_prints/cfm-dra-geisell-torres.png",
};

export function getDoctorCfmPrint(nameOrCrm?: string | null): string | null {
  if (!nameOrCrm) return null;
  const str = nameOrCrm.toLowerCase();
  
  for (const [crmKey, path] of Object.entries(DOCTOR_CFM_PRINTS)) {
    if (str.includes(crmKey.toLowerCase())) return path;
  }

  if (str.includes("jorge luiz") || str.includes("brito melo") || str.includes("11867")) return "/cfm_prints/cfo-dr-jorge-luiz.png";
  if (str.includes("anderson") || str.includes("mikalauskas") || str.includes("235755") || str.includes("3709")) return "/cfm_prints/cfm-dr-anderson-mikalauskas.png";
  if (str.includes("veronica") || str.includes("verônica") || str.includes("christine") || str.includes("20984") || str.includes("22902")) return "/cfm_prints/cfm-dra-veronica-silva.png";
  if (str.includes("edna") || str.includes("marlisia") || str.includes("9727") || str.includes("3227")) return "/cfm_prints/cfm-dra-edna-marlisia.png";
  if (str.includes("rafaella") || str.includes("soletti") || str.includes("13542")) return "/cfm_prints/cfmv-dra-rafaella-soletti.png";
  if (str.includes("breno") || str.includes("boueri") || str.includes("affonso") || str.includes("75492")) return "/cfm_prints/cfm-dr-breno-boueri.png";
  if (str.includes("milton") || str.includes("urban") || str.includes("58169")) return "/cfm_prints/cfm-dr-milton-urban.png";
  if (str.includes("raissa") || str.includes("raíssa") || str.includes("chagas") || str.includes("26470")) return "/cfm_prints/cfm-dra-raissa-chagas.png";
  if (str.includes("ana karoliny") || str.includes("karoliny") || str.includes("13942")) return "/cfm_prints/cfm-dra-ana-karoliny.png";
  if (str.includes("arthur") || str.includes("barretto") || str.includes("6871")) return "/cfm_prints/cfmv-dr-arthur-barretto.png";
  if (str.includes("natividade") || (str.includes("geraldo") && str.includes("abreu")) || str.includes("119072")) return "/cfm_prints/cfm-dr-geraldo-abreu.jpg";
  if (str.includes("jose geraldo") || str.includes("josé geraldo") || str.includes("abbade") || str.includes("32584")) return "/cfm_prints/dr-jose-geraldo.png";
  if (str.includes("daniel") && (str.includes("kobayashi") || str.includes("colombo"))) return "/cfm_prints/dr-daniel.png";
  if (str.includes("joao pedro") || str.includes("detoni") || str.includes("girardello")) return "/cfm_prints/cfm-dr-joao-pedro.png";
  if (str.includes("jose roberto") || str.includes("coutinho")) return "/cfm_prints/cfm-dr-jose-roberto.png";
  if (str.includes("angela beatriz") || str.includes("mercado")) return "/cfm_prints/cfm-dra-angela-beatriz.png";
  if (str.includes("gustavo") && (str.includes("nobre") || str.includes("damiani"))) return "/cfm_prints/cfm-dr-gustavo-nobre.png";
  if (str.includes("gustavo") && (str.includes("simoes") || str.includes("llivi"))) return "/cfm_prints/cfm-dr-gustavo-simoes.png";
  if (str.includes("albert") && (str.includes("machado") || str.includes("tenorio"))) return "/cfm_prints/cfm-dr-albert-machado.png";
  if (str.includes("guilherme") && str.includes("campos")) return "/cfm_prints/cfm-dr-guilherme-campos.png";
  if (str.includes("ingrid") && (str.includes("chiullo") || str.includes("miranda"))) return "/cfm_prints/cfm-dra-ingrid-chiullo.png";
  if ((str.includes("leonardo") && str.includes("magalh")) || str.includes("2281")) return "/cfm_prints/cfmv-dr-leonardo-magalhaes.png";
  if (str.includes("franceane") || str.includes("castanheira") || str.includes("25238")) return "/cfm_prints/cro-dra-franceane-castanheira.jpg";
  if ((str.includes("isabella") && (str.includes("araujo") || str.includes("araújo"))) || str.includes("11370")) return "/cfm_prints/cro-dra-isabella-araujo.jpg";
  if (str.includes("peterson") || str.includes("merlugo") || str.includes("142840")) return "/cfm_prints/crp-peterson-tavares.png";
  if ((str.includes("alexandre") && (str.includes("ribeiro") || str.includes("castro"))) || str.includes("17099")) return "/cfm_prints/cfm-dr-alexandre-castro.jpg";
  if (str.includes("alexandre") && (str.includes("stramandinoli") || str.includes("corrêa") || str.includes("correa"))) return "/cfm_prints/cfm-dr-alexandre-stramandinoli.png";
  if (str.includes("adeonis")) return "/cfm_prints/cfm-dr-adeonis-oliveira.png";
  if (str.includes("julio") || str.includes("sacomori") || str.includes("44830")) return "/cfm_prints/cfm-dr-julio-sacomori.png";
  if (str.includes("luiz roberto") || str.includes("medina")) return "/cfm_prints/cfm-luiz.png";
  if (str.includes("leuma")) return "/cfm_prints/cfm-leuma.png";
  if (str.includes("barbara") && str.includes("matos")) return "/cfm_prints/cfm-barbara.png";
  if (str.includes("diego") && (str.includes("cartaxo") || str.includes("jacome"))) return "/cfm_prints/cfm-diego.png";
  if (str.includes("mariana") && (str.includes("alves") || str.includes("rezende") || str.includes("135012"))) return "/cfm_prints/cfm-dra-mariana-alves.png";
  if ((str.includes("victor") && str.includes("fonseca")) || str.includes("206873")) return "/cfm_prints/cfm-dr-victor-fonseca.png";
  if ((str.includes("sadi") && str.includes("menta")) || str.includes("16301")) return "/cfm_prints/cfm-dr-sadi-menta.png";
  if ((str.includes("geovana") && (str.includes("torres") || str.includes("mozaner"))) || str.includes("98083") || str.includes("247790")) return "/cfm_prints/cfm-dra-geovana-torres.png";
  if ((str.includes("grace") && (str.includes("adriana") || str.includes("conceicao") || str.includes("conceição"))) || str.includes("190386") || str.includes("190.386") || str.includes("10372")) return "/cfm_prints/cfm-dra-grace-conceicao.png";
  if ((str.includes("otavio") || str.includes("otávio") || str.includes("bassete")) || str.includes("21907")) return "/cfm_prints/cfm-dr-otavio-bassete.png";
  if (str.includes("amir") || str.includes("hayel") || str.includes("38430") || str.includes("57711")) return "/cfm_prints/cfm-dr-amir-ali.png";
  if (str.includes("geisell") || str.includes("martinez") || str.includes("31192")) return "/cfm_prints/cfm-dra-geisell-torres.png";

  return null;
}
