#!/usr/bin/env node
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const TARGET_DB_URL = process.env.TARGET_DB_URL;
const BREVO_KEY = process.env.BREVO_SEND_API_KEY || process.env.BREVO_API_KEY;
const SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL || "plantayraizadm@gmail.com";
const REPLY_TO = process.env.BREVO_REPLY_TO_EMAIL || "contato@plantayraiz.com.br";
const EVO_URL = (process.env.EVOLUTION_URL_VPS || process.env.EVOLUTION_API_URL || "https://whatsapp.plantayraiz.com.br").replace(/\/+$/, "");
const EVO_KEY = process.env.EVOLUTION_API_KEY_VPS || process.env.EVOLUTION_API_KEY;
const EVO_INST = process.env.EVOLUTION_INSTANCE || "plantayraiz";

const DRY_RUN = process.argv.includes("--dry-run");
const STATE_FILE = "/root/pyr-migration-export/vitrine_carta_20261207_state.json";

const EXCLUDED_NAMES = [
  "leuma leao netta",
  "ana paula ferreira lima",
  "edilson bezerra",
  "edilson bizerra",
  "olivia zimeri",
  "victor henrique",
  "gustavo nobre",
  "suelen naves",
  "frederico menezes",
  "divina eterna",
  "gustavo pereira",
];

function normName(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(?:(?:dra|dr|profa|prof|psic)\.?\s+)+/, "")
    .trim()
    .replace(/\s+/g, " ");
}

function loadBlacklist() {
  const set = new Set();
  try {
    const raw = JSON.parse(fs.readFileSync("/opt/plantayraiz/scripts/evolution_optout_blacklist.json", "utf8"));
    const arr = Array.isArray(raw) ? raw : Object.keys(raw || {});
    for (const item of arr) {
      const d = String(item).replace(/\D/g, "");
      if (d.length >= 10) set.add(d.slice(-8));
    }
  } catch {}
  return set;
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { emailSent: {}, wppSent: {}, notifSent: {} };
  }
}

function saveState(st) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2));
}

const sql = `
SELECT json_agg(row_to_json(t)) FROM (
  SELECT
    d.id AS doctor_id,
    d.user_id,
    COALESCE(p.full_name, dp.full_name, '') AS full_name,
    COALESCE(d.crm, '') AS crm,
    COALESCE(d.crm_state, '') AS crm_state,
    COALESCE(u.email, '') AS email,
    COALESCE(p.phone, '') AS phone
  FROM public.doctors d
  LEFT JOIN public.profiles p ON p.id = d.user_id
  LEFT JOIN auth.users u ON u.id = d.user_id
  LEFT JOIN public.doctors_public dp ON dp.id = d.id
  ORDER BY d.created_at DESC
) t;`;

const rawJson = execFileSync("psql", [TARGET_DB_URL, "-At", "-c", sql], { encoding: "utf8" }).trim();
const allDocs = JSON.parse(rawJson || "[]");

const blacklist = loadBlacklist();
const seenUsers = new Set();
const recipients = [];

for (const d of allDocs) {
  const n = normName(d.full_name);
  if (!n) continue;
  if (EXCLUDED_NAMES.some((ex) => n.includes(ex))) continue;
  if (d.crm === "34660" && String(d.crm_state).toUpperCase() === "PE") continue; // Albert PE dup
  if (seenUsers.has(d.user_id)) continue;
  seenUsers.add(d.user_id);

  const email = (d.email || "").trim().toLowerCase();
  const validEmail = email && email.includes("@") && !email.endsWith("@plantayraiz.com.br") && !email.includes("whatsapp.") ? email : "";

  let phoneDigits = String(d.phone || "").replace(/\D/g, "");
  if (phoneDigits.length === 10 || phoneDigits.length === 11) phoneDigits = "55" + phoneDigits;
  const isOptOut = phoneDigits.length >= 10 && blacklist.has(phoneDigits.slice(-8));
  const validPhone = phoneDigits.length >= 12 && !isOptOut ? phoneDigits : "";

  recipients.push({
    doctor_id: d.doctor_id,
    user_id: d.user_id,
    full_name: d.full_name.trim(),
    crm: d.crm,
    crm_state: d.crm_state,
    email: validEmail,
    phone: validPhone,
    isOptOut,
  });
}

console.log(`Vitrine ativos elegíveis: ${recipients.length}`);
console.log(`  Com e-mail real: ${recipients.filter((r) => r.email).length}`);
console.log(`  Com WhatsApp válido (sem SAIR): ${recipients.filter((r) => r.phone).length}`);
console.log(`  Em blacklist SAIR (pular WPP): ${recipients.filter((r) => r.isOptOut).length}`);

if (DRY_RUN) {
  for (const r of recipients) {
    console.log(` - ${r.full_name} | email=${r.email ? "OK" : "-"} | wpp=${r.phone ? "OK" : r.isOptOut ? "OPT-OUT" : "-"}`);
  }
  process.exit(0);
}

const SUBJECT = "Bem-vindo à Planta y Raíz — Como funciona o seu Consultório Digital e Modelo de Parceria";

const LETTER_TEXT = `Prezado(a) Colega Médico(a) e Profissional da Saúde,

É com grande satisfação que damos as boas-vindas à Planta y Raíz.

Queremos compartilhar com transparência o propósito da nossa plataforma: nós não prestamos serviços clínicos a pacientes; nossa tecnologia existe exclusivamente para servir a você, médico e profissional da saúde. Desenvolvemos um ecossistema completo de telemedicina para que você tenha autonomia, segurança jurídica e tecnologia de ponta para atender os seus próprios pacientes.

Diferente de intermediadoras tradicionais que realizam captação e direcionamento em massa de pacientes, o nosso modelo é desenhado para empoderar a sua prática profissional e proteger a relação médico-paciente.

1. O que você recebe no Cadastro Gratuito
Ao realizar o seu cadastro na plataforma, sem qualquer taxa de adesão ou mensalidade inicial, você passa a ter acesso imediato a:

• Consultório Virtual Completo: Ambiente integrado com sala de teleconsulta por vídeo criptografada, gestão de prontuário, histórico de atendimentos e emissão de orientações.
• Card Público com Exposição Institucional: Uma página pública de perfil profissional, indexada nos motores de busca, contendo sua biografia, CRM, áreas de atuação e qualificações.
• Link Personalizado Exclusivo: Um link direto (plantayraiz.com.br/profissionais) para você divulgar em suas redes sociais, bio do Instagram, WhatsApp e cartões de visita.

2. Como Funciona a Dinâmica de Pacientes e Consultas
A lógica operacional da Planta y Raíz é simples e justa:

Seus Pacientes Próprios (Canal Direto):
• Você compartilha o seu link personalizado com os seus seguidores e contatos.
• O paciente acessa diretamente o seu perfil, escolhe o horário disponível na sua agenda e realiza o pagamento via Pix ou cartão.
• A plataforma processa a cobrança de forma automatizada e com total segurança antifraude, retendo apenas uma taxa operacional de 7% por consulta concluída para cobrir custos de gateway, hospedagem e infraestrutura de telemedicina.
• Os 93% restantes são transferidos integralmente para você.

Distribuição de Pacientes Remanescentes (Tráfego Orgânico da Plataforma):
• Pacientes espontâneos que encontram o portal institucional sem a indicação direta de um profissional específico são direcionados prioritariamente para os médicos assinantes mensalistas.
• Os profissionais cadastrados no plano gratuito participam dessa distribuição como fila de apoio: caso nenhum assinante esteja disponível ou online no momento exato em que o paciente busca o atendimento, o algoritmo busca automaticamente os médicos gratuitos que estiverem online e ativos na plataforma naquele instante.

3. Segurança, Cobrança e Profissionalismo
Você não precisa se preocupar com maquininhas, conferência manual de comprovantes Pix ou cobrança de pacientes em atraso. Nossa infraestrutura cuida do checkout seguro, da liberação automática da sala de consulta após a confirmação bancária e da proteção dos seus dados sob as diretrizes da LGPD e do Conselho Federal de Medicina.

Seu consultório digital está pronto para operar. Compartilhe seu link exclusivo, atenda de onde estiver e conte com a nossa retaguarda técnica para impulsionar a sua telemedicina.

Atenciosamente,

Equipe Técnica e Médica — Planta y Raíz
Plataforma de Infraestrutura e Tecnologia em Saúde
https://plantayraiz.com.br`;

const WPP_TEXT = `*${SUBJECT}*\n\n${LETTER_TEXT}\n\n_(Para não receber novos avisos pelo WhatsApp, responda SAIR)_`;

const HTML_BODY = `<!DOCTYPE html><html><body style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#1f2937;max-width:640px;margin:0 auto;padding:24px;">
<div style="border-bottom:3px solid #16a34a;padding-bottom:12px;margin-bottom:20px;">
  <h2 style="margin:0;color:#14532d;">Planta y Raíz — Consultório Digital</h2>
  <p style="margin:4px 0 0;color:#4b5563;font-size:13px;">Plataforma de Infraestrutura e Tecnologia em Saúde</p>
</div>
${LETTER_TEXT.split("\n\n").map((p) => {
  if (p.startsWith("1. ") || p.startsWith("2. ") || p.startsWith("3. ")) {
    const [title, ...rest] = p.split("\n");
    return `<h3 style="color:#14532d;margin-top:20px;margin-bottom:8px;">${title}</h3><p style="margin:0 0 12px;">${rest.join("<br/>")}</p>`;
  }
  return `<p style="margin:0 0 12px;">${p.replace(/\n/g, "<br/>")}</p>`;
}).join("\n")}
</body></html>`;

const state = loadState();
let emailOk = 0, emailFail = 0, wppOk = 0, wppFail = 0;

// 1. E-MAIL VIA BREVO
console.log("\n=== DISPARO 1: E-MAIL VIA BREVO ===");
for (const r of recipients) {
  if (!r.email) continue;
  if (state.emailSent[r.email]) {
    emailOk++;
    continue;
  }
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": BREVO_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: "Planta y Raíz — Equipe Técnica e Médica", email: SENDER_EMAIL },
        replyTo: { email: REPLY_TO, name: "Planta y Raíz" },
        to: [{ email: r.email, name: r.full_name }],
        subject: SUBJECT,
        htmlContent: HTML_BODY,
        textContent: LETTER_TEXT,
      }),
    });
    if (res.ok) {
      state.emailSent[r.email] = { name: r.full_name, at: new Date().toISOString() };
      saveState(state);
      emailOk++;
    } else {
      const txt = await res.text().catch(() => "");
      console.error(`EMAIL FAIL ${r.full_name} (${res.status}): ${txt.slice(0, 120)}`);
      emailFail++;
    }
  } catch (err) {
    console.error(`EMAIL ERR ${r.full_name}: ${err.message}`);
    emailFail++;
  }
  await new Promise((res) => setTimeout(res, 600));
}
console.log(`E-MAILS CONCLUÍDOS: ok=${emailOk} fail=${emailFail}`);

// 2. WHATSAPP VIA EVOLUTION API (cadência segura de 10s entre profissionais já cadastrados)
console.log("\n=== DISPARO 2: WHATSAPP VIA EVOLUTION API ===");
for (const r of recipients) {
  if (!r.phone) continue;
  if (state.wppSent[r.phone]) {
    wppOk++;
    continue;
  }
  try {
    const res = await fetch(`${EVO_URL}/message/sendText/${encodeURIComponent(EVO_INST)}`, {
      method: "POST",
      headers: { apikey: EVO_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        number: r.phone,
        options: { delay: 1500, presence: "composing" },
        text: WPP_TEXT,
      }),
    });
    if (res.ok) {
      state.wppSent[r.phone] = { name: r.full_name, at: new Date().toISOString() };
      saveState(state);
      wppOk++;
      console.log(`WPP OK (${wppOk}): ${r.full_name}`);
    } else {
      const txt = await res.text().catch(() => "");
      console.error(`WPP FAIL ${r.full_name} (${res.status}): ${txt.slice(0, 120)}`);
      wppFail++;
    }
  } catch (err) {
    console.error(`WPP ERR ${r.full_name}: ${err.message}`);
    wppFail++;
  }
  await new Promise((res) => setTimeout(res, 10000));
}
console.log(`\n=== RESUMO FINAL ===`);
console.log(`E-mail (Brevo): ${emailOk} enviados, ${emailFail} falhas`);
console.log(`WhatsApp (Evolution): ${wppOk} enviados, ${wppFail} falhas`);
