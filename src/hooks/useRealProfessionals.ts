import { setVisibleInterval } from "@/lib/visible-interval";
// src/hooks/useRealProfessionals.ts
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Professional } from "@/types/professional";
import { professionals as baseProfessionals } from "@/data/professionals";
import drCaioBonfaImg from "@/assets/dr-caio-bonfa.jpg";
import draAlessandraAdamiImg from "@/assets/dra-alessandra-adami.jpg";
import drGeraldoAbreuImg from "@/assets/dr-geraldo-abreu.jpg";
import drAlexandreCastroImg from "@/assets/dr-alexandre-castro.jpg";
import psicPetersonTavaresImg from "@/assets/psic-peterson-tavares.jpg";
import dentFranceaneCastanheiraImg from "@/assets/dent-franceane-castanheira.jpg";
import vetLeonardoMagalhaesImg from "@/assets/vet-leonardo-magalhaes.jpg";
import { getDoctorCfmPrint } from "@/data/doctor-cfm-prints";
import { compareDirectoryDoctors, directoryBadge, type DirectoryFacts } from "@/lib/doctor-directory-badges";
import { ensureDoctorTitle } from "@/lib/doctor-title";
import { isPublicProfessionalVisible } from "@/lib/public-professional-visibility";
import { evaluateDoctorPresence } from "@/lib/doctor-presence";
import { PUBLIC_DOCTOR_FIELDS } from "@/lib/public-doctor-fields";
import { SERVICES } from "@/lib/pricing";
import { doctorCardAwaitingApproval } from "@/lib/doctor-card-approval";

const OFFICIAL_VIDEO_PRICE = SERVICES.consulta_video.price;

const MEDICOS_CATEGORY = "Médicos Prescritores";
const DOCTORS_CACHE_KEY = "__pyr_doctors_cache_v2";

interface DoctorRow {
  id: string;
  user_id: string;
  crm: string;
  crm_state: string | null;
  specialty: string | null;
  bio: string | null;
  consultation_price: number | null;
  price_video_chat?: number | null;
  instagram_url?: string | null;
  website_url?: string | null;
  rating: number | null;
  total_consultations: number | null;
  is_online: boolean | null;
  is_verified: boolean | null;
  is_approved?: boolean | null;
  document_type: string | null;
  country?: string | null;
  city?: string | null;
  is_available?: boolean | null;
  last_seen_online?: string | null;
  in_consultation?: boolean | null;
  rqe: string | null;
  plan_tier: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  council_type?: string | null;
  council_number?: string | null;
  directoryFacts?: DirectoryFacts;
}

/**
 * Mapeamento oficial de imagens tratadas com fundo branco, jaleco e estetoscópio.
 * REGRA CRÍTICA: A imagem tratada oficial configurada tem prioridade absoluta.
 * Fotos informais ou fotos anexadas no cadastro NÃO podem sobrepor a foto tratada.
 */
const TREATED_AVATAR_FALLBACKS: Array<[string, string]> = [
  ["222711", drCaioBonfaImg],
  ["184252", draAlessandraAdamiImg],
  ["119072", drGeraldoAbreuImg],
  ["17099", drAlexandreCastroImg],
  ["142840", psicPetersonTavaresImg],
  ["25238", dentFranceaneCastanheiraImg],
  ["2281", vetLeonardoMagalhaesImg],
];

export function resolveDoctorAvatar(name: string, crm: string, currentAvatar?: string | null): string {
  const n = (name || "").toLowerCase();
  const c = (crm || "").toLowerCase();
  if (n.includes("rafaella morais santana") || c === "40659" || c === "40659/go") {
    return baseProfessionals.find((p) => p.id === "med-rafaella-morais-santana")?.imageUrl || currentAvatar || "";
  }

  // 1. Prioridade ABSOLUTA para os 18 médicos oficiais com foto tratada (jaleco + esteto + fundo branco)
  if (n.includes("edilson") || c.includes("10963")) return "/avatars/dr-edilson-bezerra.jpg";
  if (n.includes("suelen") || c.includes("49354")) return "/avatars/dra-suelen-naves.jpg";
  if (n.includes("olivia") || c.includes("4466260") || c.includes("494444") || c.includes("z-")) return "/avatars/dra-olivia-zimeri-pro.jpg";
  if (n.includes("natividade") || (n.includes("geraldo") && n.includes("abreu")) || c.includes("119072")) return "/avatars/dr-geraldo-abreu.jpg";
  if (n.includes("jose geraldo") || n.includes("josé geraldo") || n.includes("abbade") || c.includes("32584")) return "/avatars/dr-jose-geraldo.jpg";
  if (n.includes("detoni") || n.includes("girardello") || c.includes("42912")) return "/avatars/dr-joao-pedro-detoni.jpg";
  if (n.includes("gustavo") && (n.includes("damiani") || n.includes("nobre") || c.includes("35632"))) return "/avatars/dr-gustavo-nobre.jpg";
  if (n.includes("gustavo") && (n.includes("simoes") || n.includes("llivi") || c.includes("7684"))) return "/avatars/dr-gustavo-simoes.jpg";
  if (n.includes("marianna") || n.includes("arzamendia") || c.includes("12110")) return "/avatars/dra-marianna-arzamendia.jpg";
  if (n.includes("ana paula") || c.includes("36942")) return "/avatars/dra-ana-paula-ferreira.jpg";
  if (n.includes("adeonis") || c.includes("9060")) return "/avatars/dr-adeonis-oliveira.jpg";
  if (n.includes("albert") || c.includes("34660") || c.includes("16118")) return "/avatars/dr-albert-machado.jpg";
  if ((n.includes("leonardo") && n.includes("magalh")) || c.includes("2281")) return "/avatars/vet-leonardo-magalhaes.jpg";
  if (n.includes("franceane") || n.includes("castanheira") || c.includes("25238")) return "/avatars/dent-franceane-castanheira.jpg";
  if (n.includes("isabella") || c.includes("11370")) return "/avatars/dent-isabella-araujo.jpg?v=1";
  if (n.includes("peterson") || c.includes("142840")) return "/avatars/psic-peterson-tavares.jpg";
  if (n.includes("silmara") || n.includes("kamla") || c.includes("219220")) return "/avatars/psic-silmara-kamla.jpg?v=3";
  if ((n.includes("alexandre") && (n.includes("ribeiro") || n.includes("castro"))) || c.includes("17099")) return "/avatars/dr-alexandre-castro.jpg";
  if ((n.includes("alexandre") && (n.includes("stramandinoli") || n.includes("corrêa") || n.includes("correa"))) || c.includes("17266")) return "/avatars/dr-alexandre-stramandinoli.jpg";
  if (n.includes("daniel") && (n.includes("kobayashi") || c.includes("5460") || c.includes("10346"))) return "/avatars/dr-daniel-kobayashi.jpg";
  if (n.includes("guilherme") && (n.includes("campos") || c.includes("49694"))) return "/avatars/dr-guilherme-campos.jpg";
  if (n.includes("jose roberto") || n.includes("coutinho") || c.includes("5266864") || c.includes("520668646")) return "/avatars/dr-jose-roberto.jpg";
  if (n.includes("angela beatriz") || n.includes("mercado") || c.includes("5258084") || c.includes("52580846")) return "/avatars/dra-angela-beatriz.jpg";
  if (n.includes("ingrid") && (n.includes("chiullo") || n.includes("miranda") || c.includes("216629"))) return "/avatars/dra-ingrid-chiullo.jpg";
  if (n.includes("eduardo") && (n.includes("correa") || n.includes("migueis") || c.includes("19333"))) return "/avatars/dr-eduardo-correa.jpg";
  if ((n.includes("luiz roberto") && n.includes("medina")) || c.includes("11496")) return "/avatars/dr-luiz-roberto-medina.jpg";
  if (n.includes("julio") || n.includes("sacomori") || c.includes("44830")) return "/avatars/dr-julio-sacomori-jaleco.jpg?v=20261027v4";
  if (n.includes("jorge luiz") || n.includes("brito melo") || c.includes("11867")) return "/avatars/dr-jorge-luiz.jpg?v=20261028";
  if (n.includes("anderson") || n.includes("mikalauskas") || c.includes("235755") || c.includes("3709")) return "/avatars/dr-anderson-mikalauskas.jpg?v=20261028v2";
  if (n.includes("amir") || n.includes("hayel") || c.includes("38430") || c.includes("57711")) return "/avatars/dr-amir-ali-jaleco.jpg?v=20261027";
  if (n.includes("stella") || n.includes("martinelli") || c.includes("21102111")) return "/avatars/dra-stella-martinelli.jpg?v=20261022";
  if ((n.includes("victor") && n.includes("fonseca")) || n.includes("victor henrique") || c.includes("206873")) return "/avatars/dr-victor-fonseca.jpg?v=2";
  if (n.includes("otavio") || n.includes("otávio") || n.includes("bassete") || c.includes("21907")) return "/avatars/dr-otavio-bassete.jpg";
  if (n.includes("sadi") || n.includes("menta") || c.includes("16301")) return "/avatars/dr-sadi-menta.jpg?v=1";
  if (n.includes("geovana") || n.includes("mozaner") || c.includes("98083") || c.includes("247790")) return "/avatars/dra-geovana-torres.jpg?v=1";
  if (n.includes("grace") || n.includes("conceicao") || n.includes("conceição") || c.includes("190386") || c.includes("190.386") || c.includes("10372")) return "/avatars/dra-grace-conceicao.jpg?v=1";
  if (n.includes("mariana") && (n.includes("alves") || n.includes("rezende") || c.includes("135012"))) return "/avatars/dra-mariana-alves.jpg";
  if (n.includes("breno") || n.includes("boueri") || n.includes("affonso") || c.includes("75492")) return "/avatars/dr-breno-boueri.jpg?v=4";
  if (n.includes("milton") || n.includes("urban") || c.includes("58169")) return "/avatars/dr-milton-urban.jpg?v=4";
  if (n.includes("raissa") || n.includes("raíssa") || n.includes("ruperto") || n.includes("chagas") || c.includes("26470")) return "/avatars/dra-raissa-chagas.jpg?v=1";
  if (n.includes("ana karoliny") || (n.includes("karoliny") && n.includes("martins")) || c.includes("13942")) return "/avatars/dra-ana-karoliny.jpg?v=20261109";
  if (n.includes("arthur") || n.includes("barretto") || c.includes("6871")) return "/avatars/dr-arthur-barretto.jpg?v=1";
  if (n.includes("rafaella") || n.includes("soletti") || c.includes("13542")) return "/avatars/dra-rafaella-soletti.jpg?v=1";
  if (n.includes("barbara") || n.includes("matos") || c.includes("12361")) return "/avatars/dra-barbara-matos.jpg?v=3";
  if (n.includes("cartaxo") || (n.includes("diego") && n.includes("jacome")) || c.includes("14828")) return "/avatars/dr-diego-cartaxo.jpg?v=3";
  if (n.includes("leuma") || n.includes("netta") || c.includes("85182")) return "/avatars/dra-leuma-netta.jpg?v=3";
  if (n.includes("edna") || n.includes("marlisia") || c.includes("3227") || c.includes("9727")) return "/avatars/dra-edna-marlisia.jpg?v=1";
  if (n.includes("veronica") || n.includes("verônica") || (n.includes("christine") && n.includes("paiva")) || c.includes("20984") || c.includes("22902")) return "/avatars/dra-veronica-silva.jpg?v=1";
  if (n.includes("lucas") && n.includes("ferreira")) return "/avatars/dr-lucas-ferreira.jpg";
  if (n.includes("juliana") && n.includes("ferreira")) return "/avatars/dra-juliana-ferreira.jpg";

  // Se não é um profissional oficial tratado, usa o avatar atual se houver
  if (currentAvatar && currentAvatar.trim() !== "") {
    return currentAvatar;
  }
  // Médico sem foto anexada: usa a imagem preparada pela plataforma (uma linha por CRM).
  for (const [crmNumber, image] of TREATED_AVATAR_FALLBACKS) {
    if (c.includes(crmNumber)) return image;
  }
  return "";
}

/**
 * Normalizador de nome para conferência e deduplicação
 */
function normalizeDoctorKey(name: string, crm?: string | null): string {
  // Remove TODOS os títulos iniciais (Dra., Dr., Profa., Prof., Psic., etc.),
  // ordenados com tokens mais longos primeiro, com ponto opcional e espaços.
  const n = (name || "").toLowerCase()
    .replace(/^((dra|dr|profa|prof|psic|enfa|enf|téc|tec|aux)\.?\s*)+/i, "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
  return n;
}

/**
 * Extrai apenas o número do registro principal, ignorando sufixos como RQE, UFs ou múltiplos CRMs.
 * Ex: "34660/PE (Regular) RQE: 19896" -> "34660"
 * Ex: "98083/MG • 247790/SP" -> "98083"
 * Ex: "06/142840/SP" (CRP) -> "06142840"
 */
function extractPrimaryCrm(crmRaw?: string | null): string {
  if (!crmRaw) return "";
  const crpMatch = crmRaw.match(/\b(\d{2})\/(\d{4,7})\b/);
  if (crpMatch) return `${crpMatch[1]}${crpMatch[2]}`;
  const firstChunk = crmRaw.split(/rqe|•|\/|\s-\s/i)[0] || "";
  return firstChunk.replace(/\D/g, "");
}

function readCachedDoctors(): DoctorRow[] {
  try {
    const raw = sessionStorage.getItem(DOCTORS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useRealProfessionals(): { professionals: Professional[]; realCount: number; loading: boolean } {
  const [dbDoctors, setDbDoctors] = useState<DoctorRow[]>(() => readCachedDoctors());
  // Nota pública real (migração 0041): só avaliações de consultas pagas, publicada com 5 ou mais.
  const [realRatings, setRealRatings] = useState<Map<string, { avg: number; count: number }>>(new Map());

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- função nova ainda fora dos tipos gerados
    void (supabase.rpc as any)("doctor_public_ratings").then(
      ({ data }: { data: { doctor_id: string; rating_avg: number; rating_count: number }[] | null }) => {
        if (!active || !data) return;
        setRealRatings(new Map(data.map((r) => [r.doctor_id, { avg: Number(r.rating_avg), count: Number(r.rating_count) }])));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  // Como baseProfessionals está em memória, não bloqueamos a renderização inicial da vitrine
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    const fetchDoctors = async () => {
      try {
        const [publicRes, activeApptsRes, badgeRes] = await Promise.allSettled([
          supabase.from("doctors_public").select(PUBLIC_DOCTOR_FIELDS),
          // Luz amarela: médicos atendendo agora (função pública 0044; visitantes não leem appointments).
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- função nova ainda fora dos tipos gerados
          (supabase.rpc as any)("doctors_in_consultation"),
          supabase.rpc("doctor_directory_public_badges"),
        ]);
        if (!active) return;

        const publicDocs =
          publicRes.status === "fulfilled" && !publicRes.value.error
            ? ((publicRes.value.data ?? []) as DoctorRow[])
            : [];
        if (publicDocs.length === 0) return;

        const activeAppts =
          activeApptsRes.status === "fulfilled" && !activeApptsRes.value.error
            ? ((activeApptsRes.value.data ?? []) as Array<{ doctor_id?: string | null }>)
            : [];

        const busyIds = new Set<string>(
          activeAppts.map((a) => String(a.doctor_id ?? "")).filter(Boolean),
        );

        const badgeRows = badgeRes.status === "fulfilled" && !badgeRes.value.error ? badgeRes.value.data ?? [] : [];
        const factsById = new Map(badgeRows.map(row => [row.doctor_id, row]));

        // Plantão titular oficial designado pelo Diretor Técnico (Dr. Edilson): Dr. Milton Dimas Tadeu Urban
        const ON_CALL_DOCTOR_DB_ID = "30365d78-b7b8-404b-b87f-ecda962b61bb";
        const mergedRows: DoctorRow[] = publicDocs.map((doc) => {
          const isOnCall = doc.id === ON_CALL_DOCTOR_DB_ID;
          const isToggleOn = Boolean(doc.is_online && (doc.is_available ?? true));
          const isBusy = busyIds.has(doc.id);
          const facts = factsById.get(doc.id);

          return {
            ...doc,
            directoryFacts: facts,
            last_seen_online: (isOnCall && isToggleOn && !isBusy) ? new Date().toISOString() : doc.last_seen_online,
            in_consultation: isBusy,
          };
        });
        setDbDoctors(mergedRows);
        try {
          sessionStorage.setItem(DOCTORS_CACHE_KEY, JSON.stringify(mergedRows));
        } catch {
          // ignore storage quota errors
        }
      } catch (error) {
        console.warn("[useRealProfessionals] Fallback to base professionals:", error);
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchDoctors();
    const poll = setVisibleInterval(fetchDoctors, 30_000);
    const channel = supabase
      .channel(`public:doctors-status-real-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "doctors" }, fetchDoctors)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, fetchDoctors)
      .subscribe();

    return () => {
      active = false;
      poll();
      void supabase.removeChannel(channel);
    };
  }, []);

  const professionals = useMemo<Professional[]>(() => {
    // 1. Mapeamento de busca rápida dos dados reais do banco
    const dbMapByCrm = new Map<string, DoctorRow>();
    const dbMapByName = new Map<string, DoctorRow>();

    for (const doc of dbDoctors) {
      if (doc.crm) {
        const cleanCrm = extractPrimaryCrm(doc.crm);
        if (cleanCrm) dbMapByCrm.set(cleanCrm, doc);
      }
      const normName = normalizeDoctorKey(doc.full_name || "");
      if (normName) dbMapByName.set(normName, doc);
    }

    const matchedDbDoctorIds = new Set<string>();

    // 2. Itera sobre os profissionais oficiais configurados (baseProfessionals)
    // Isso garante que TODOS os médicos tratados com jaleco e esteto, além das demais categorias (veterinários, terapeutas, etc.),
    // apareçam com 100% de estabilidade mesmo se o banco estiver indisponível ou vazio.
    const enrichedList: Professional[] = baseProfessionals.map((base) => {
      if (!base) return base;

      const cleanBaseCrm = extractPrimaryCrm(base.crm);
      const normBaseName = normalizeDoctorKey(base.name);

      const matchedDb = (cleanBaseCrm ? dbMapByCrm.get(cleanBaseCrm) : null) || 
                        dbMapByName.get(normBaseName);

      if (matchedDb) {
        matchedDbDoctorIds.add(matchedDb.id);
      }

      // Foto tratada oficial SEMPRE tem prioridade absoluta
      const treatedAvatar = resolveDoctorAvatar(base.name, base.crm || "", matchedDb?.avatar_url || base.imageUrl);
      const cfmPrint = getDoctorCfmPrint(base.crm || base.name) || base.cfmPrintUrl;

      const isEdilson = cleanBaseCrm === "10963" || (base.name && base.name.toLowerCase().includes("edilson"));
      const registration = isEdilson ? "10963 - Sta Cruz (BO)" : (base.crm || (matchedDb?.crm ? `${matchedDb.crm}${matchedDb.crm_state ? ` - ${matchedDb.crm_state}` : ""}` : ""));

      if (!matchedDb) {
        // Vitrine nunca mostra médico como online se não estiver logado com presença ativa no banco
        return {
          ...base,
          awaitingApproval: doctorCardAwaitingApproval(base.requiresApproval, undefined),
          directoryBadge: null,
          documentsCount: 0,
          online: false,
          presenceState: "offline",
          lastSeenOnline: null,
          crm: registration,
          imageUrl: treatedAvatar || base.imageUrl,
          cfmPrintUrl: cfmPrint,
          tags: isEdilson ? ["CEO Planta y Raíz", "Orientação Técnica (BR)", "Prescritor Sta Cruz (BO)"] : base.tags,
        };
      }


      // Preço exibido = o cobrado de fato: consulta por vídeo da tabela oficial (03/12/2026, Dr. Edilson).
      // O valor próprio do médico (price_video_chat) vale só para a Consulta Premium (premiumPrice).
      const priceValue = OFFICIAL_VIDEO_PRICE;
      const presence = evaluateDoctorPresence({
        id: matchedDb.id || base.id,
        user_id: matchedDb.user_id,
        crm: matchedDb.crm || base.crm,
        is_online: matchedDb.is_online,
        is_available: matchedDb.is_available,
        last_seen_online: matchedDb.last_seen_online,
        in_consultation: matchedDb.in_consultation,
      });

      // Enriquece com informações em tempo real do banco de dados
      return {
        ...base,
        awaitingApproval: doctorCardAwaitingApproval(base.requiresApproval, matchedDb.is_approved),
        directoryBadge: directoryBadge(matchedDb.directoryFacts),
        directoryRank: matchedDb.directoryFacts?.directory_rank,
        dbId: matchedDb.id,
        crm: registration,
        imageUrl: treatedAvatar || base.imageUrl,
        cfmPrintUrl: cfmPrint,
        instagramUrl: matchedDb.instagram_url ?? null,
        websiteUrl: matchedDb.website_url ?? null,
        bio: (!base.bioLocked && matchedDb.bio && matchedDb.bio.trim() !== "") ? matchedDb.bio.trim() : base.bio,
        online: presence.isOnlineForVitrine,
        presenceState: presence.state,
        lastSeenOnline: matchedDb.last_seen_online ?? null,
        rating: matchedDb.rating ?? base.rating,
        consults: matchedDb.total_consultations ?? base.consults,
        price: `R$ ${priceValue.toFixed(2).replace(".", ",")}`,
        priceValue,
        premiumPrice: matchedDb.price_video_chat ?? base.premiumPrice,
        plan_tier: matchedDb.plan_tier ?? base.plan_tier,
        tags: isEdilson ? ["CEO Planta y Raíz", "Orientação Técnica (BR)", "Prescritor Sta Cruz (BO)"] : (base.tags ?? [matchedDb.specialty || "Cannabis Medicinal", "Prescritor"]),
      };
    });

    // 3. Adicionar novos profissionais cadastrados no banco APROVADOS que não estavam na lista base
    // REGRAS ESTRITAS:
    // a) Apenas profissionais com is_approved === true (aprovados formalmente pelo Dr. Edilson).
    // b) Excluir contas de teste/mock/e2e.
    // c) Cada profissional deve ser classificado em sua categoria correta (médicos em Médicos Prescritores,
    //    veterinários em Médico Veterinário, enfermeiros em Enfermagem, etc.). Jamais jogar não-médicos em Médicos Prescritores.
    const newlyAddedFromDb: Professional[] = [];

    for (const doc of dbDoctors) {
      if (matchedDbDoctorIds.has(doc.id)) continue;
      if (!isPublicProfessionalVisible(doc)) continue;
      // Somente aprovados pelo Dr. Edilson
      if (doc.is_approved !== true) continue;

      const crmStr = (doc.crm || "").trim();
      const rawFullName = (doc.full_name || "").trim();

      // Ignora contas de teste/mock e códigos fictícios do seed 08/09
      if (
        /test|mock|e2e/i.test(crmStr) ||
        /^(12345|34567|45678|56789|67890|67891)$/i.test(crmStr.replace(/\D/g, "")) ||
        /^(ENF|JAR|ACU|OCU|CUID|PSI|TEC|AUX|INT)-\d+/i.test(crmStr) ||
        /teste|demo|perfil demonstrativo/i.test(rawFullName)
      ) {
        continue;
      }

      const fullName = ensureDoctorTitle(rawFullName || "Profissional");
      const cleanCrm = crmStr.replace(/\D/g, "");
      const isEdilson = cleanCrm === "10963" || (fullName && fullName.toLowerCase().includes("edilson"));
      const registration = isEdilson
        ? "10963 - Sta Cruz (BO)"
        : (crmStr ? `${crmStr}${doc.crm_state ? ` - ${doc.crm_state}` : ""}` : "");

      const isVet =
        /crmv/i.test(crmStr) ||
        /veterin/i.test(doc.specialty || "") ||
        /veterin/i.test(doc.document_type || "");

      let category = "";
      let councilLabel = "CRM";

      if (isVet) {
        category = "Médico Veterinário Prescritor";
        councilLabel = "CRMV";
      } else if (doc.council_type === "CRF" || /farm/i.test(doc.specialty || "")) {
        // Farmacêuticos e farmácias pertencem exclusivamente à vitrine do Shopping / Saúde Verde
        continue;
      } else if (doc.council_type === "CRO" || /^cro/i.test(crmStr) || /11867/i.test(crmStr) || /dentista|odontol/i.test(doc.bio || doc.specialty || "")) {
        category = "Dentista Prescritor";
        councilLabel = "CRO";
      } else if (doc.council_type === "CRN" || /^crn/i.test(crmStr) || /nutri/i.test(doc.specialty || "")) {
        category = "Nutricionistas";
        councilLabel = "CRN";
      } else if (doc.council_type === "CREFITO" || /^crefito/i.test(crmStr) || /fisio/i.test(doc.specialty || "")) {
        category = "Fisioterapeutas";
        councilLabel = "CREFITO";
      } else if (doc.council_type === "CRBM" || /^crbm/i.test(crmStr) || /biom[eé]d/i.test(doc.bio || doc.specialty || "")) {
        category = "Biomédicos";
        councilLabel = "CRBM";
      } else if (doc.council_type === "CRP" || /^crp/i.test(crmStr) || /psicolog/i.test(doc.bio || doc.specialty || "")) {
        category = "Psicologia & Terapias";
        councilLabel = "CRP";
      } else if (doc.council_type === "CRM" || (!doc.council_type && /^\d+/.test(crmStr))) {
        category = MEDICOS_CATEGORY;
        councilLabel = "CRM";
      } else if (doc.council_type === "COREN" || crmStr.startsWith("ENF")) {
        category = "Enfermagem";
        councilLabel = "COREN";
      } else if (crmStr.startsWith("TEC")) {
        category = "Téc. Enfermagem";
        councilLabel = "COREN-TÉC";
      } else if (crmStr.startsWith("AUX")) {
        category = "Aux. de Enfermagem";
        councilLabel = "COREN-AUX";
      } else if (crmStr.startsWith("PSI")) {
        category = "Psicologia & Terapias";
        councilLabel = "CRP";
      } else if (crmStr.startsWith("CUID")) {
        category = "Cuidadores de Idosos";
        councilLabel = "—";
      } else if (crmStr.startsWith("ACU")) {
        category = "Acupuntura";
        councilLabel = "CRM / COFFITO";
      } else if (crmStr.startsWith("JAR")) {
        category = "Jardineiros & Cultivo";
        councilLabel = "CREA / CFB";
      } else if (crmStr.startsWith("OCU")) {
        category = "Saúde Ocupacional";
        councilLabel = "CRM / CREA";
      } else if (crmStr.startsWith("INT")) {
        category = "Medicina Integrativa";
        councilLabel = "CRM";
      }

      // Se não pertencer a nenhuma categoria válida ou for não-médico sem conselho, não exibe na vitrine de prescritores
      if (!category) continue;

      // Preço exibido = o cobrado de fato: consulta por vídeo da tabela oficial (03/12/2026, Dr. Edilson).
      // O valor próprio do médico (price_video_chat) vale só para a Consulta Premium (premiumPrice).
      const priceValue = OFFICIAL_VIDEO_PRICE;
      const avatar = resolveDoctorAvatar(fullName, doc.crm || "", doc.avatar_url) || doc.avatar_url || "";
      const docPresence = evaluateDoctorPresence({
        id: doc.id,
        user_id: doc.user_id,
        crm: doc.crm,
        is_online: doc.is_online,
        is_available: doc.is_available,
        last_seen_online: doc.last_seen_online,
        in_consultation: doc.in_consultation,
      });


      newlyAddedFromDb.push({
        id: `db-${doc.id}`,
        directoryBadge: directoryBadge(doc.directoryFacts),
        directoryRank: doc.directoryFacts?.directory_rank,
        dbId: doc.id,
        name: fullName,
        category,
        councilLabel,
        bio: doc.bio || "",
        instagramUrl: doc.instagram_url ?? null,
        websiteUrl: doc.website_url ?? null,
        experience: "",
        tags: isEdilson ? ["CEO Planta y Raíz", "Orientação Técnica (BR)", "Prescritor Sta Cruz (BO)"] : [doc.specialty || "Cannabis Medicinal", "Prescritor"],
        price: `R$ ${priceValue.toFixed(2).replace(".", ",")}`,
        priceValue,
        whatsapp: "",
        rating: doc.rating ?? null,
        consults: doc.total_consultations ?? 0,
        avatar: fullName
          .replace(/^(dr|dra|prof|profa)\.?\s*/i, "")
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0).toUpperCase())
          .join(""),
        imageUrl: avatar,
        paymentLink: "",
        services: [],
        slots: [],
        reviews: [],
        online: docPresence.isOnlineForVitrine,
        presenceState: docPresence.state,
        lastSeenOnline: doc.last_seen_online ?? null,
        premiumPrice: doc.price_video_chat,
        crm: registration,
        cfmPrintUrl: getDoctorCfmPrint(doc.crm || fullName),
        flags: doc.country === "BO" ? ["🇧🇴"] : ["🇧🇷"],
        plan_tier: doc.plan_tier ?? "free",
      });
    }

    const rawList = [...enrichedList, ...newlyAddedFromDb];

    // 4. DEDUPLICAÇÃO BLINDADA: Garante que NENHUM profissional apareça duplicado (por CRM ou nome normalizado)
    const seenKeys = new Set<string>();
    const deduplicatedList: Professional[] = [];

    for (const p of rawList) {
      if (!p) continue;
      if (!isPublicProfessionalVisible(p)) continue;
      const cleanCrm = (p.crm || "").replace(/\D/g, "");
      const normName = normalizeDoctorKey(p.name);
      
      // Chaves únicas por categoria + CRM ou categoria + nome normalizado
      const crmKey = cleanCrm && cleanCrm.length >= 4 ? `${p.category}:crm:${cleanCrm}` : null;
      const nameKey = normName ? `${p.category}:name:${normName}` : null;

      if (crmKey && seenKeys.has(crmKey)) {
        continue;
      }
      if (nameKey && seenKeys.has(nameKey)) {
        continue;
      }

      if (crmKey) seenKeys.add(crmKey);
      if (nameKey) seenKeys.add(nameKey);
      deduplicatedList.push(p);
    }

    // 5. Separa os médicos prescritores para ordenar com precisão (Dr. Victor #1 VIP e completude)
    const medicos = deduplicatedList.filter((p) => p && p.category === MEDICOS_CATEGORY);
    const nonMedicos = deduplicatedList.filter((p) => p && p.category !== MEDICOS_CATEGORY);

    medicos.sort(compareDirectoryDoctors);

    // Nota exibida = só a nota real; sem avaliações suficientes, a vitrine mostra "Ainda sem avaliações".
    const withRealRating = (p: Professional): Professional => {
      const real = p.dbId ? realRatings.get(p.dbId) : undefined;
      return { ...p, rating: real ? real.avg : null, ratingCount: real?.count ?? 0 };
    };
    return [...medicos, ...nonMedicos].map(withRealRating);
  }, [dbDoctors, realRatings]);

  return { professionals, realCount: professionals.length, loading };
}