#!/usr/bin/env node
import fs from "node:fs";

const STATE_FILE = "/root/pyr-migration-export/farmacias_brevo_20261210_state.json";
const BREVO_API_KEY = process.env.BREVO_API_KEY;
if (!BREVO_API_KEY) {
  console.error("Missing BREVO_API_KEY");
  process.exit(1);
}

const RECIPIENTS = [
  // Barueri / Alphaville
  { name: "Naturaville Produtos Naturais e Farmácia de Manipulação", city: "Barueri / Alphaville", email: "orcamento@naturaville.com.br" },
  { name: "Bioathos Farmácia de Manipulação", city: "Barueri / Alphaville", email: "atos.alphaville@gmail.com" },
  { name: "Dermovida Fórmulas Alphaville", city: "Barueri / Alphaville", email: "dermovida.alpha@gmail.com" },
  { name: "Dermovida Fórmulas (Rede)", city: "Barueri / Osasco", email: "contato@dermovida.com.br" },
  { name: "Cittrus Farmácia de Manipulação", city: "Barueri / Alphaville", email: "cittrus@cittrus.far.br" },
  { name: "Oficina da Fórmula", city: "Barueri / Alphaville", email: "contato@oficinadaformula.com.br" },
  { name: "Biohervas Farmácia de Manipulação", city: "Barueri", email: "atendimento@biohervas.com.br" },
  { name: "Fórmula e Vida Farmácia de Manipulação", city: "Barueri", email: "formulaevida1@gmail.com" },
  { name: "Alpha Farma Farmácia de Manipulação", city: "Alphaville", email: "atendimento@alphafarma.com.br" },
  { name: "Formulados Farma", city: "Barueri / Alphaville", email: "contato@formulados.com.br" },
  { name: "Drogaria Iguatemi", city: "Alphaville", email: "sac@drogariaiguatemi.com.br" },
  // Osasco
  { name: "OKF — Okada Farma", city: "Osasco", email: "atendimento@okadafarma.com.br" },
  { name: "Fitofar Farmácia de Manipulação", city: "Osasco", email: "contato@fitofar.com.br" },
  { name: "Manifarma", city: "Osasco", email: "manifarma@terra.com.br" },
  { name: "Farmad'oro Farmácia de Manipulação", city: "Osasco", email: "osasco@farmadoro.com.br" },
  { name: "Exclusiva Pharma Osasco", city: "Osasco", email: "osasco@exclusivapharmaosasco.com.br" },
  { name: "Casa das Fórmulas", city: "Osasco", email: "contato@casadasformulas.com.br" },
  { name: "Hiper Magistral", city: "Osasco", email: "contato@hmagistral.com.br" },
  { name: "Farmácia Ananda Praça", city: "Osasco", email: "contato@farmaciaananda.com.br" },
];

const state = fs.existsSync(STATE_FILE)
  ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8"))
  : { sent: {}, errors: {} };

const DRY_RUN = process.argv.includes("--dry-run");
const intervalArg = process.argv.find((a) => a.startsWith("--interval-ms="));
const INTERVAL_MS = intervalArg ? Number(intervalArg.split("=")[1]) : 1200;

function buildHtml(r) {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; color: #1f2937; max-width: 600px; margin: 0 auto; line-height: 1.6;">
    <p>Olá, equipe <strong>${r.name}</strong>!</p>
    <p>Somos a <strong>Planta y Raiz</strong> (CNPJ 30.740.319/0001-14), plataforma de saúde digital com rede presencial em <strong>Barueri, Alphaville e Osasco</strong>.</p>
    <p>Estamos estruturando nossa rede de <strong>farmácias parceiras</strong> para aparecer no mapa e na vitrine para pacientes com receita médica da região, além de catálogo técnico para médicos prescritores cadastrados.</p>
    <ul>
      <li><strong>Cadastro gratuito em 1 minuto:</strong> na etapa inicial basta informar os dados básicos da farmácia (sem CPF e sem anexar documentos na entrada).</li>
      <li><strong>Homologação regulatória:</strong> CRF, AFE/Alvará e demais documentos são enviados depois, no painel da farmácia, antes da publicação na vitrine.</li>
      <li><strong>100% dentro das normas da ANVISA (RDC 327/2019 e RDC 660/2022):</strong> sem publicidade de produtos de cannabis ao público geral e dispensação exclusivamente mediante receita médica válida.</li>
      <li><strong>Sem mensalidade obrigatória:</strong> cadastro grátis; taxa tecnológica de 5% apenas sobre vendas concluídas na plataforma.</li>
    </ul>
    <p style="margin: 24px 0;">
      <a href="https://plantayraiz.com.br/farmacias-parceiras" style="background: #10b981; color: #ffffff; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;">
        Conhecer e cadastrar minha farmácia
      </a>
    </p>
    <p style="font-size: 13px; color: #4b5563;">
      Link direto: <a href="https://plantayraiz.com.br/farmacias-parceiras">https://plantayraiz.com.br/farmacias-parceiras</a>
    </p>
    <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
    <p style="font-size: 12px; color: #6b7280;">
      Equipe Planta y Raiz · Plataforma de Infraestrutura e Tecnologia em Saúde · plantayraiz.com.br<br />
      Caso não tenha interesse em receber novos contatos, basta responder este e-mail com a palavra <strong>SAIR</strong> que removeremos imediatamente o endereço da nossa lista.
    </p>
  </div>`;
}

async function main() {
  let ok = 0;
  let skipped = 0;
  let fail = 0;

  for (const r of RECIPIENTS) {
    const key = r.email.toLowerCase();
    if (state.sent[key]) {
      skipped++;
      continue;
    }
    if (DRY_RUN) {
      console.log("[DRY-RUN]", r.email, "-", r.name);
      continue;
    }
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": BREVO_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: "Planta y Raiz", email: "contato@plantayraiz.com.br" },
        replyTo: { name: "Planta y Raiz", email: "contato@plantayraiz.com.br" },
        to: [{ email: r.email, name: r.name }],
        subject: `Convite de parceria gratuita — Rede de Farmácias em ${r.city} | Planta y Raiz`,
        htmlContent: buildHtml(r),
      }),
    });
    const txt = await res.text();
    if (res.ok) {
      let msgId = null;
      try { msgId = JSON.parse(txt).messageId || null; } catch {}
      state.sent[key] = { at: new Date().toISOString(), name: r.name, messageId: msgId };
      ok++;
      console.log("OK", r.email, msgId);
    } else {
      state.errors[key] = { at: new Date().toISOString(), status: res.status, body: txt.slice(0, 200) };
      fail++;
      console.error("FAIL", r.email, res.status, txt.slice(0, 150));
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    const remaining = RECIPIENTS.filter((item) => !state.sent[item.email.toLowerCase()]).length;
    if (remaining > 0) {
      console.log(`[WAIT] Aguardando ${Math.round(INTERVAL_MS / 60000)} min antes do próximo envio (${remaining} restantes)...`);
      await new Promise((res) => setTimeout(res, INTERVAL_MS));
    }
  }
  console.log(`SUMMARY: sent=${ok} skipped=${skipped} fail=${fail} total=${RECIPIENTS.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
