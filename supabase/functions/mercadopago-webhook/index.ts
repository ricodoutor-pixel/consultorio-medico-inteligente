import { insertOrientationSessionOnce } from "../_shared/orientation-session.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { canEnterOrientation } from "../_shared/orientation-triage.ts";
import { notifyPaymentConfirmedOnce, notifyRecipientOnce, buildDoctorConsultationMessage } from "../_shared/payment-notify.ts";
import { CLINIC_REF, settleClinicPayment } from "../_shared/clinic-booking.ts";
import { corsHeaders, getCorsHeaders } from "../_shared/cors.ts";
import { getPaymentServices } from "../_shared/payment-catalog.ts";
import { paymentCoversConsultation } from "../_shared/consultation-price.ts";
import { DOCTOR_PLAN_SKUS, doctorPlanBySku } from "../_shared/doctor-plans.ts";
import { sendPagamentoAprovadoOnce } from "../_shared/ga4-measurement.ts";

const getFirstEnv = (...names: string[]) => {
  for (const name of names) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  return null;
};

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const body = await req.json();
    console.log("Webhook received:", JSON.stringify(body));

    const { type, data } = body;
    const action = body.action || type;
    const paymentId = data?.id || body.data?.id;

    if (!paymentId) {
      return new Response(JSON.stringify({ error: "No payment ID" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // === ADMIN REPLAY MODE (skip signature + idempotency for admin-triggered reprocess) ===
    let isAdminReplay = false;
    if (req.headers.get("x-admin-replay") === "1") {
      const authHeader = req.headers.get("Authorization") || "";
      const jwt = authHeader.replace(/^Bearer\s+/i, "");
      if (jwt) {
        const { data: { user } } = await supabase.auth.getUser(jwt);
        if (user) {
          const { data: roleRow } = await supabase
            .from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
          if (roleRow) {
            isAdminReplay = true;
            console.log(`[admin-replay] Authorized for user ${user.id}, payment ${paymentId}`);
            // Remove existing webhook_events row(s) for this payment so reprocessing isn't blocked
            await supabase.from("webhook_events")
              .delete()
              .eq("gateway", "mercadopago")
              .eq("external_reference", String(paymentId));
          }
        }
      }
      if (!isAdminReplay) {
        return new Response(JSON.stringify({ error: "Admin replay not authorized" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Verify MercadoPago webhook signature (skipped on admin replay)
    const mpWebhookSecret = getFirstEnv("MERCADOPAGO_WEBHOOK_SECRET", "MERCADO_PAGO_WEBHOOK_SECRET");
    const newMpToken = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN") || null;
    const legacyMpToken = Deno.env.get("MERCADOPAGO_ACCESS_TOKEN") || null;
    const hasDistinctLegacyToken = Boolean(legacyMpToken && legacyMpToken !== newMpToken);
    const xSignature = req.headers.get("x-signature");
    const xRequestId = req.headers.get("x-request-id");

    let signatureVerified = isAdminReplay;
    if (!isAdminReplay) {
      if (!mpWebhookSecret) {
        console.error("MERCADOPAGO_WEBHOOK_SECRET not configured — refusing webhook");
        return new Response(JSON.stringify({ error: "Webhook secret not configured" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (xSignature) {
        const parts = xSignature.split(",");
        const tsPart = parts.find((p: string) => p.trim().startsWith("ts="));
        const v1Part = parts.find((p: string) => p.trim().startsWith("v1="));
        const ts = tsPart?.split("=")?.[1];
        const v1 = v1Part?.split("=")?.[1];

        if (ts && v1) {
          const manifest = `id:${paymentId};request-id:${xRequestId};ts:${ts};`;
          const key = await crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(mpWebhookSecret),
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign"]
          );
          const sigBuf = await crypto.subtle.sign(
            "HMAC",
            key,
            new TextEncoder().encode(manifest)
          );
          const expected = Array.from(new Uint8Array(sigBuf))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");

          if (expected === v1) {
            signatureVerified = true;
            console.log("Webhook signature verified successfully");
          }
        }
      }

      if (!signatureVerified && !hasDistinctLegacyToken) {
        console.error("Invalid or missing webhook signature");
        return new Response(JSON.stringify({ error: "Invalid signature" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (!newMpToken && !legacyMpToken) {
      console.error("MERCADO_PAGO_ACCESS_TOKEN not configured");
      return new Response(JSON.stringify({ status: "received", warning: "MP token not configured" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Consulta a API do Mercado Pago:
    // - Se a assinatura bate com a conta nova (ou admin replay): consulta conta nova primeiro,
    //   e em caso de 404 consulta a conta antiga (MERCADOPAGO_ACCESS_TOKEN) para assinaturas/Pix legados.
    // - Se a assinatura NÃO bate (webhook vindo da conta antiga após troca do segredo):
    //   consulta EXCLUSIVAMENTE a API da conta antiga; só aceita se a API confirmar 200 OK.
    const fetchMpWithAccount = async (url: string): Promise<{ resp: Response; account: "new" | "legacy" } | null> => {
      if (signatureVerified) {
        if (newMpToken) {
          const rNew = await fetch(url, { headers: { Authorization: `Bearer ${newMpToken}` } });
          if (rNew.ok) return { resp: rNew, account: "new" };
          if (rNew.status !== 404 || !hasDistinctLegacyToken) {
            return { resp: rNew, account: "new" };
          }
        }
        if (legacyMpToken) {
          const rOld = await fetch(url, { headers: { Authorization: `Bearer ${legacyMpToken}` } });
          return { resp: rOld, account: "legacy" };
        }
        return null;
      }
      // Assinatura não validou na conta nova: exige confirmação direta na API da conta antiga.
      if (!legacyMpToken) return null;
      const rOld = await fetch(url, { headers: { Authorization: `Bearer ${legacyMpToken}` } });
      return { resp: rOld, account: "legacy" };
    };

    // Assinaturas recorrentes (preapproval): os avisos chegam com IDs que não são de pagamento.
    // subscription_authorized_payment → resolve o pagamento real da cobrança mensal.
    // subscription_preapproval → apenas status da assinatura (sem valor a registrar).
    const topic = String(body.topic || type || "");
    let resolvedPaymentId = String(paymentId);
    if (topic === "subscription_preapproval" || topic === "preapproval") {
      if (!signatureVerified) {
        const preCheck = await fetchMpWithAccount(`https://api.mercadopago.com/preapproval/${encodeURIComponent(String(paymentId))}`);
        if (!preCheck?.resp.ok) {
          console.error("[preapproval] Invalid signature and not confirmed on legacy account");
          return new Response(JSON.stringify({ error: "Invalid signature" }), {
            status: 401,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
      console.log(`[preapproval] status update for ${paymentId} — sem pagamento a registrar`);
      return new Response(JSON.stringify({ status: "received", module: "preapproval" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (topic === "subscription_authorized_payment" || topic === "authorized_payment") {
      const apLookup = await fetchMpWithAccount(`https://api.mercadopago.com/authorized_payments/${encodeURIComponent(String(paymentId))}`);
      if (!signatureVerified && !apLookup?.resp.ok) {
        console.error("[authorized_payment] Invalid signature and not confirmed on legacy account");
        return new Response(JSON.stringify({ error: "Invalid signature" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const ap = apLookup?.resp.ok ? await apLookup.resp.json() : null;
      const realId = ap?.payment?.id;
      if (!realId) {
        console.log(`[authorized_payment] ${paymentId} ainda sem pagamento vinculado (status ${ap?.status ?? apLookup?.resp.status})`);
        return new Response(JSON.stringify({ status: "received", module: "authorized_payment" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      resolvedPaymentId = String(realId);
    }

    const mpLookup = await fetchMpWithAccount(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(resolvedPaymentId)}`);
    if (!mpLookup || !mpLookup.resp.ok) {
      if (!signatureVerified) {
        console.error("Invalid webhook signature and payment not confirmed on legacy MP API");
        return new Response(JSON.stringify({ error: "Invalid signature" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.error("MP API error:", mpLookup?.resp.status ?? "no_token");
      return new Response(JSON.stringify({ status: "received", error: "MP API error" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payment = await mpLookup.resp.json();
    if (!signatureVerified) {
      console.log(`[webhook] Legacy account API confirmed payment ${payment.id} (status=${payment.status})`);
    } else if (mpLookup.account === "legacy") {
      console.log(`[webhook] Resolved payment ${payment.id} via legacy account fallback`);
    }

    // === IDEMPOTENCY GUARD (após autenticação/confirmação na API do MP) ===
    // Use x-request-id when present (MP retries reuse it). Fallback: paymentId+action.
    const eventKey = xRequestId || `${paymentId}:${action || "unknown"}`;
    const { error: idempErr } = await supabase
      .from("webhook_events")
      .insert({
        gateway: "mercadopago",
        event_id: eventKey,
        event_type: action || null,
        external_reference: String(paymentId),
        payload: body,
      });
    if (idempErr) {
      // 23505 = unique_violation → evento já processado, retorna 200 silencioso
      if ((idempErr as any).code === "23505") {
        console.log(`[idempotency] Duplicate webhook ${eventKey} — skipping`);
        return new Response(JSON.stringify({ status: "duplicate", event_id: eventKey }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.error("[idempotency] Insert error (non-fatal):", idempErr);
    }
    console.log("Payment details:", JSON.stringify({
      id: payment.id,
      status: payment.status,
      amount: payment.transaction_amount,
      payer_email: payment.payer?.email,
      external_reference: payment.external_reference,
    }));

    // GA4: "pagamento_aprovado" uma vez por pagamento, em segundo plano (nunca atrasa nem
    // derruba a confirmação; sem GA4_API_SECRET não faz nada).
    if (payment.status === "approved") {
      const gaTask = sendPagamentoAprovadoOnce(supabase, {
        paymentId: String(payment.id),
        amount: Number(payment.transaction_amount || 0),
        externalReference: payment.external_reference,
        metadata: payment.metadata,
      }).catch(() => "error");
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(gaTask);
    }

    // Calculate split using Digital Franchise tiers
    const totalAmount = payment.transaction_amount || 0;
    const metadata = payment.metadata || {};
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const isMarketplace =
      metadata.type === "marketplace" || metadata.type === "marketplace_order";

    // === SAÚDE VERDE — Subscription activation/renewal (handled inline, returns early) ===
    if (metadata.module === "saude_verde" && metadata.user_id) {
      if (payment.status === "approved") {
        const { data: existing } = await supabase
          .from("saude_verde_subscriptions")
          .select("id, expires_at, renewal_count, affiliate_referrer, plan_id, card_number, saude_verde_plans(period)")
          .eq("user_id", metadata.user_id)
          .eq("card_number", metadata.card_number)
          .maybeSingle();

        const planPeriod = (existing?.saude_verde_plans as { period?: string } | null)?.period || "mensal";
        const days = planPeriod === "anual" ? 365 : 30;
        const nowTs = Date.now();
        const baseTs = existing?.expires_at && new Date(existing.expires_at).getTime() > nowTs
          ? new Date(existing.expires_at).getTime()
          : nowTs;
        const newExpiresAt = new Date(baseTs + days * 24 * 60 * 60 * 1000).toISOString();
        const isRenewal = (existing?.renewal_count ?? 0) > 0 || (existing?.expires_at && new Date(existing.expires_at).getTime() > nowTs);

        const updatePayload: Record<string, unknown> = {
          status: "active",
          expires_at: newExpiresAt,
          renewal_count: (existing?.renewal_count ?? 0) + (isRenewal ? 1 : 0),
          last_payment_id: String(paymentId),
          expiry_reminded_at: null,
          updated_at: new Date().toISOString(),
        };
        if (!existing?.expires_at) updatePayload.started_at = new Date().toISOString();

        const { data: sub } = await supabase
          .from("saude_verde_subscriptions")
          .update(updatePayload)
          .eq("user_id", metadata.user_id)
          .eq("card_number", metadata.card_number)
          .select("id, card_number, plan_id, affiliate_referrer")
          .maybeSingle();

        // === AFFILIATE COMMISSION (R$ 5, first activation only) ===
        if (sub && !isRenewal && sub.affiliate_referrer) {
          try {
            const { error: commErr } = await supabase
              .from("saude_verde_referral_commissions")
              .insert({
                affiliate_user_id: sub.affiliate_referrer,
                referred_user_id: metadata.user_id,
                subscription_id: sub.id,
                payment_id: String(paymentId),
                amount_brl: 5.00,
                status: "paid",
              });
            if (!commErr) {
              await supabase.rpc("credit_affiliate_wallet", {
                _user_id: sub.affiliate_referrer,
                _amount: 5.00,
              });
              console.log(`💸 R$5 commission credited to affiliate ${sub.affiliate_referrer}`);
            }
          } catch (e) {
            console.error("[saude_verde] commission error:", e);
          }
        }

        // WhatsApp notification
        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("full_name, whatsapp")
            .eq("id", metadata.user_id)
            .maybeSingle();

          const evolutionUrl = Deno.env.get("EVOLUTION_API_URL");
          const evolutionKey = Deno.env.get("EVOLUTION_API_KEY");
          const instance = Deno.env.get("EVOLUTION_INSTANCE") || "plantayraiz";
          if (profile?.whatsapp && sub && evolutionUrl && evolutionKey) {
            const expFmt = new Date(newExpiresAt).toLocaleDateString("pt-BR");
            const title = isRenewal ? "RENOVADO" : "ATIVADO";
            await fetch(`${evolutionUrl}/message/sendText/${instance}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: evolutionKey },
              body: JSON.stringify({
                number: profile.whatsapp,
                text: `🌿 *Cartão Saúde Verde ${title}!*\n\nOlá ${profile.full_name || ""}! Seu cartão *${sub.card_number}* está ativo.\n\n✅ Até 80% de desconto em consultas, exames e farmácias\n📅 Válido até *${expFmt}* (${days} dias)\n🔁 Renovação automática ativada\n\nAcesse: https://plantayraiz.com.br/saude-verde/cartao`,
              }),
            }).catch((err) => console.error("[saude_verde] WhatsApp dispatch:", err));
          }
        } catch (notifyErr) {
          console.error("[saude_verde] notify error:", notifyErr);
        }

        console.log(`🌿 Saúde Verde ${isRenewal ? "renewed" : "activated"} for user ${metadata.user_id}, expires ${newExpiresAt}`);
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "saude_verde", payment_status: payment.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    const externalRef = payment.external_reference || "";

    // === REDE PRESENCIAL (clinic_bookings) — encerra aqui; nunca chega à fila de telemedicina ===
    if (externalRef.startsWith(CLINIC_REF)) {
      try {
        const outcome = await settleClinicPayment(supabase, payment);
        return new Response(JSON.stringify({ status: outcome, module: "clinic_booking" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (e) {
        // Libera o evento para o Mercado Pago tentar de novo; senão um paciente pago ficaria sem confirmação.
        console.error("[clinic-booking]", (e as Error).message);
        await supabase.from("webhook_events").delete().eq("gateway", "mercadopago").eq("event_id", eventKey);
        return new Response(JSON.stringify({ error: "retry" }), {
          status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Aceita os dois formatos usados pelos checkouts: `cart-<id>` (create-cart-payment)
    // e `cart:<id>` (mp-checkout / carrinho de prescrição).
    const isCartPayment = externalRef.startsWith("cart-") || externalRef.startsWith("cart:");
    const isBrisaOrientacao = externalRef.startsWith("brisa-orientacao-");

    // === PEDIDO DO SHOPPING / FARMÁCIA (split 95% lojista · 5% plataforma) ===
    if (externalRef.startsWith("order:")) {
      const shopOrderId = externalRef.slice("order:".length);
      const { data: shopOrder } = await supabase
        .from("orders")
        .select("id, user_id, vendor_id, subtotal, total, shipping_cost, platform_fee, vendor_net_amount, status")
        .eq("id", shopOrderId)
        .maybeSingle();

      if (!shopOrder) {
        return new Response(JSON.stringify({ status: "ignored", reason: "order_not_found" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const approved = payment.status === "approved";
      const newStatus = approved ? "paid" : payment.status === "rejected" ? "failed" : "pending";
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const products = Number(shopOrder.subtotal || 0);
      const platformFee = Number(shopOrder.platform_fee ?? round2(products * 0.05));
      const vendorNet = Number(
        shopOrder.vendor_net_amount ?? round2(Number(shopOrder.total || 0) - platformFee),
      );

      if (shopOrder.status !== "paid") {
        await supabase
          .from("orders")
          .update({
            status: newStatus,
            payment_id: String(paymentId),
            platform_fee: platformFee,
            vendor_net_amount: vendorNet,
            settlement_receipt: {
              provider: "mercado_pago",
              model: "marketplace_95_5",
              payment_id: String(paymentId),
              payment_status: payment.status,
              gross_amount: Number(shopOrder.total || 0),
              products_amount: products,
              shipping_amount: Number(shopOrder.shipping_cost || 0),
              platform_fee: platformFee,
              vendor_net_amount: vendorNet,
              settled_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          })
          .eq("id", shopOrder.id);
      }

      if (approved && shopOrder.vendor_id && shopOrder.status !== "paid") {
        await supabase.from("vendor_sales_splits").insert({
          order_id: shopOrder.id,
          vendor_id: shopOrder.vendor_id,
          total_item_amount: products,
          platform_fee_5pct: platformFee,
          vendor_net_95pct: vendorNet,
          payout_status: "pending",
        }).then(({ error }) => error && console.warn("[order] split insert", error.message));

        await supabase.from("vendor_transactions").insert({
          vendor_id: shopOrder.vendor_id,
          buyer_id: shopOrder.user_id,
          type: "sale",
          amount: Number(shopOrder.total || 0),
          platform_fee: platformFee,
          vendor_amount: vendorNet,
          status: "completed",
          payment_method: "mercado_pago",
          payment_id: String(paymentId),
          notes: `Pedido ${shopOrder.id}`,
        }).then(({ error }) => error && console.warn("[order] transaction insert", error.message));

        const { data: vendorRow } = await supabase
          .from("vendors")
          .select("user_id, balance, total_sales, store_name")
          .eq("id", shopOrder.vendor_id)
          .maybeSingle();

        if (vendorRow) {
          await supabase
            .from("vendors")
            .update({
              balance: round2(Number(vendorRow.balance || 0) + vendorNet),
              total_sales: Number(vendorRow.total_sales || 0) + 1,
              updated_at: new Date().toISOString(),
            })
            .eq("id", shopOrder.vendor_id);

          if (vendorRow.user_id) {
            await supabase.from("notifications").insert({
              user_id: vendorRow.user_id,
              title: "Novo pedido pago",
              message: `Pedido confirmado de R$ ${Number(shopOrder.total || 0).toFixed(2)}. Repasse líquido: R$ ${vendorNet.toFixed(2)}. Envie e informe o código de rastreio.`,
              type: "order",
              action_url: "/farmacia-virtual",
              metadata: { order_id: shopOrder.id, payment_id: String(paymentId) },
            });
          }
        }
      }

      if (approved && shopOrder.user_id) {
        await supabase.from("notifications").insert({
          user_id: shopOrder.user_id,
          title: "Pagamento confirmado",
          message: `Seu pedido de R$ ${Number(shopOrder.total || 0).toFixed(2)} foi aprovado. Você receberá o código de rastreio assim que a farmácia despachar.`,
          type: "order",
          action_url: "/shopping",
          metadata: { order_id: shopOrder.id },
        });
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "marketplace_order", order_status: newStatus }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }




    // === BRISA ORIENTAÇÃO TÉCNICA (R$30 via WhatsApp) — branch dedicado ===
    // Não existe appointment pré-criado; registramos pagamento, notificamos Dr. Edilson
    // e o paciente direto pelo WhatsApp. Escrow/NPS/payout virão quando o appointment
    // for criado após a consulta.
    if (isBrisaOrientacao) {
      const orientacaoPhone = String(metadata.phone || "").replace(/\D/g, "") || null;
      const orientacaoName = metadata.name || payment.payer?.first_name || null;
      const orientacaoEmail = payment.payer?.email || null;

      // Upsert idempotente
      const { error: upsertErr } = await supabase
        .from("brisa_orientacao_payments")
        .upsert({
          payment_id: String(payment.id),
          external_reference: externalRef,
          status: payment.status,
          amount: payment.transaction_amount || 0,
          patient_phone: orientacaoPhone,
          patient_name: orientacaoName,
          patient_email: orientacaoEmail,
          patient_user_id: metadata.user_id || null,
          raw_payload: payment,
          updated_at: new Date().toISOString(),
        }, { onConflict: "payment_id" });
      if (upsertErr) console.error("[brisa-orientacao] upsert error:", upsertErr);

      const orderStatus = payment.status === "approved" ? "approved" : payment.status === "rejected" ? "rejected" : "pending";
      const { error: orderUpdateError } = await supabase
        .from("orientacao_tecnica_orders")
        .update({
          status: orderStatus,
          mp_payment_id: String(payment.id),
          mp_preference_id: payment.preference_id ? String(payment.preference_id) : null,
          updated_at: new Date().toISOString(),
        })
        .eq("external_reference", externalRef);
      if (orderUpdateError) console.error("[brisa-orientacao] order update:", orderUpdateError.message);

      if (payment.status === "approved") {
        const evolutionUrl = Deno.env.get("EVOLUTION_API_URL");
        const evolutionKey = Deno.env.get("EVOLUTION_API_KEY");
        const instance = Deno.env.get("EVOLUTION_INSTANCE") || "plantayraiz";
        const adminPhone = Deno.env.get("ADMIN_WHATSAPP") || "5511987131241";
        const amount = (payment.transaction_amount || 30).toFixed(2);
        const grossVal = Number(payment.transaction_amount) || 30;
        const feeVal = Math.round(grossVal * 0.07 * 100) / 100;
        const payoutVal = Math.round((grossVal - feeVal) * 100) / 100;

        // Grava na tabela oficial de pagamentos (payments) para contabilização no painel
        await supabase.from("payments").upsert({
          mp_payment_id: String(payment.id),
          patient_id: metadata.user_id || null,
          doctor_id: null,
          gross_amount: grossVal,
          platform_fee_pct: 7.00,
          platform_fee_amount: feeVal,
          doctor_net_amount: payoutVal,
          status: "paid",
          payment_method: "mercadopago",
          paid_at: new Date().toISOString(),
        }, { onConflict: "mp_payment_id" }).then(({ error }: { error?: any }) => error && console.warn("[brisa-orientacao] payments upsert", error.message));

        // Abre a sessão imediatamente; a próxima mensagem do paciente já entra na orientação paga.
        if (orientacaoPhone) {
          const { error: sessionError } = await supabase.rpc("open_ot_agent_session", {
            _phone: orientacaoPhone,
            _name: orientacaoName,
            _minutes: 30,
          });
          if (sessionError) console.error("[brisa-orientacao] session open:", sessionError.message);
        }

        // 1) Notifica Dr. Edilson
        if (evolutionUrl && evolutionKey) {
          const drMsg =
            `🩺 *Parabéns, Doutor!*\n\n` +
            `Mais uma *Orientação Técnica* realizada e auditada com sucesso! ✅\n\n` +
            `💰 Valor: R$ ${amount} (confirmado)\n` +
            `👤 Paciente: ${orientacaoName || "—"}\n` +
            `📱 WhatsApp: ${orientacaoPhone ? `+${orientacaoPhone}` : "—"}\n` +
            `🆔 Ref: ${externalRef}\n\n` +
            `Inicie a consulta pelo WhatsApp do paciente. Após concluir, registre a orientação para liberar o repasse.`;
          await fetch(`${evolutionUrl}/message/sendText/${instance}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: evolutionKey },
            body: JSON.stringify({ number: adminPhone, text: drMsg }),
          }).catch((err) => console.error("[brisa-orientacao] dr notify:", err));

          // 2) Confirma para o paciente
          if (orientacaoPhone) {
            const patientMsg =
              `✅ *Pagamento confirmado — Planta y Raiz*\n\n` +
              `Olá ${orientacaoName?.split(" ")[0] || ""}! Recebemos seu pagamento de *R$ ${amount}*.\n\n` +
              `🤖 Seu atendimento com a *Enfª Brisa* está liberado neste WhatsApp. Ela é uma assistente virtual, com supervisão técnica da Dra. Suelen Naves Rodrigues, CRM 49354/PR.\n\n` +
              `Responda a esta mensagem para iniciar sua Orientação Técnica. A decisão clínica e qualquer prescrição permanecem sob responsabilidade de um médico humano habilitado.`;
            await fetch(`${evolutionUrl}/message/sendText/${instance}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", apikey: evolutionKey },
              body: JSON.stringify({ number: orientacaoPhone, text: patientMsg }),
            }).catch((err) => console.error("[brisa-orientacao] patient notify:", err));
          }

          await supabase
            .from("brisa_orientacao_payments")
            .update({
              doctor_notified_at: new Date().toISOString(),
              patient_notified_at: orientacaoPhone ? new Date().toISOString() : null,
            })
            .eq("payment_id", String(payment.id));
        }

        // 3) Notifica admins no app
        const { data: adminRoles } = await supabase
          .from("user_roles").select("user_id").eq("role", "admin");
        if (adminRoles) {
          for (const admin of adminRoles) {
            await supabase.from("notifications").insert({
              user_id: admin.user_id,
              title: "💰 Orientação Técnica paga",
              message: `R$ ${amount} de ${orientacaoName || "paciente"} (${orientacaoPhone || "sem telefone"}). Dr. Edilson notificado.`,
              type: "payment_received",
              action_url: "/admin-master",
            });
          }
        }

        console.log(`✅ [brisa-orientacao] R$ ${amount} processado — paciente ${orientacaoPhone?.slice(0, 4)}*** notificado`);
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "brisa_orientacao", payment_status: payment.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // === ORIENTAÇÃO TÉCNICA (R$ 30 - Web & Agente) ===
    const isOrientacaoTecnica =
      externalRef.startsWith("orientacao_tecnica") ||
      externalRef.startsWith("orientacao:") ||
      metadata.sku === "orientacao_tecnica" ||
      metadata.sku === "orientacao" ||
      metadata.type === "orientacao_tecnica";

    if (isOrientacaoTecnica) {
      const platformFee = round2(totalAmount * 0.07);
      const doctorPayout = round2(totalAmount - platformFee);
      // Preço autoritativo da Orientação Técnica: R$ 30. Valor menor nunca libera a sala.
      const amountOk = Number(totalAmount) === 30;
      const approvedOk = payment.status === "approved" && amountOk;
      if (payment.status === "approved" && !amountOk) {
        console.error(`[orientacao-tecnica] valor inválido R$ ${totalAmount} para ${externalRef} — sala NÃO liberada`);
      }
      const orderStatus = approvedOk
        ? "approved"
        : payment.status === "approved"
          ? "failed"
          : payment.status === "rejected" ? "rejected" : "pending";
      const { data: existingOrder } = await supabase
        .from("orientacao_tecnica_orders")
        .select("id, user_id, ai_analysis, patient_name, triagem, flow_status, paid_at")
        .eq("external_reference", externalRef)
        .maybeSingle();
      const refUserId = externalRef.includes(":") ? externalRef.split(":")[1] : null;
      const uuidLike = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
      const orientacaoUserId: string | null =
        (existingOrder as any)?.user_id || (uuidLike(metadata.user_id) ? metadata.user_id : null) || (uuidLike(refUserId) ? refUserId : null);

      // 1. Atualiza ou insere em orientacao_tecnica_orders (fonte principal do Admin / Command Center 360)
      const { data: updatedOrders } = await supabase
        .from("orientacao_tecnica_orders")
        .update({
          ...(approvedOk ? { paid_at: existingOrder?.paid_at || payment.date_approved || new Date().toISOString(), flow_status: existingOrder?.flow_status === "aguardando_pagamento" ? "pago" : (existingOrder?.flow_status || "pago") } : {}),
          status: orderStatus,
          mp_payment_id: String(payment.id),
          amount: totalAmount,
          platform_fee: platformFee,
          doctor_payout: doctorPayout,
          updated_at: new Date().toISOString(),
        })
        .eq("external_reference", externalRef)
        .select("id");

      if (!updatedOrders || updatedOrders.length === 0) {
        const patientName = metadata.name || (payment.payer?.first_name ? `${payment.payer.first_name || ""} ${payment.payer.last_name || ""}`.trim() : null) || "Paciente";
        const patientEmail = payment.payer?.email || metadata.user_email || null;
        const patientPhone = metadata.phone ? String(metadata.phone).replace(/\D/g, "") : (payment.payer?.phone?.number || "");

        await supabase.from("orientacao_tecnica_orders").insert({
          external_reference: externalRef,
          patient_name: patientName,
          patient_email: patientEmail,
          patient_whatsapp: patientPhone,
          amount: totalAmount,
          platform_fee: platformFee,
          doctor_payout: doctorPayout,
          payment_method: "mercadopago",
          mp_payment_id: String(payment.id),
          mp_preference_id: payment.preference_id ? String(payment.preference_id) : null,
          status: orderStatus,
          currency: "BRL",
          topic: "Orientação Técnica",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      // 2. Registra em payment_webhooks para o Dashboard Financeiro e BI
      await supabase.from("payment_webhooks").insert({
        payment_id: String(payment.id),
        status: payment.status,
        amount: totalAmount,
        payer_email: payment.payer?.email || "unknown",
        raw_data: payment,
        action: action,
        platform_fee: platformFee,
        doctor_payout: doctorPayout,
        split_processed: payment.status === "approved",
      });

      // 3. Upsert em brisa_orientacao_payments para o painel /admin/brisa-orientacoes
      await supabase.from("brisa_orientacao_payments").upsert({
        payment_id: String(payment.id),
        external_reference: externalRef,
        status: payment.status,
        amount: totalAmount,
        patient_phone: metadata.phone ? String(metadata.phone).replace(/\D/g, "") : null,
        patient_name: metadata.name || payment.payer?.first_name || "Paciente",
        patient_email: payment.payer?.email || null,
        patient_user_id: orientacaoUserId,
        raw_payload: payment,
        updated_at: new Date().toISOString(),
      }, { onConflict: "payment_id" });

      if (approvedOk) {
        // 3b. Grava na tabela oficial de pagamentos (payments) para contabilização no painel
        await supabase.from("payments").upsert({
          mp_payment_id: String(payment.id),
          patient_id: orientacaoUserId || null,
          doctor_id: null,
          gross_amount: totalAmount || 30,
          platform_fee_pct: 7.00,
          platform_fee_amount: platformFee,
          doctor_net_amount: doctorPayout,
          status: "paid",
          payment_method: "mercadopago",
          paid_at: new Date().toISOString(),
        }, { onConflict: "mp_payment_id" }).then(({ error }: { error?: any }) => error && console.warn("[orientacao] payments upsert", error.message));

        // 4. Libera a sessão da Orientação Técnica no banco com status 'ready' (AGENTS.md)
        if (orientacaoUserId && existingOrder?.flow_status !== "aguardando_pagamento" && canEnterOrientation({ status: orderStatus }, existingOrder?.triagem || {})) {
          let triageObj: Record<string, unknown> = existingOrder?.triagem || {};
          if (!Object.keys(triageObj).length && (existingOrder as any)?.ai_analysis) {
            try { triageObj = JSON.parse((existingOrder as any).ai_analysis); } catch { /* ignore */ }
          }
          await insertOrientationSessionOnce(supabase, {
            user_id: orientacaoUserId,
            external_reference: externalRef,
            mp_payment_id: String(payment.id),
            triage: triageObj,
            status: "ready",
            messages_count: 0,
            started_at: null,
            expires_at: null,
          });
        }

        // 4b. Registra transação em escrow_transactions para métricas de receita
        await supabase.from("escrow_transactions").insert({
          patient_id: orientacaoUserId,
          amount: totalAmount,
          platform_fee: platformFee,
          doctor_payout: doctorPayout,
          type: "consultation",
          status: "completed",
        });

        // 5. Notificação WhatsApp ao Dr. Edilson Bezerra (Admin) — uma única vez por pedido,
        // com registro de tentativa/entrega em payment_notify_log.
        const { data: otPatientProfile } = orientacaoUserId
          ? await supabase.from("profiles").select("full_name").eq("id", orientacaoUserId).maybeSingle()
          : { data: null };
        await notifyPaymentConfirmedOnce(supabase, {
          externalReference: externalRef,
          patientName: (otPatientProfile as any)?.full_name || metadata.name || payment.payer?.first_name || "Paciente",
          amountBrl: totalAmount,
          service: "Orientação Técnica",
          paymentId: String(payment.id),
        });

        // 6. Notificação in-app aos administradores
        const { data: adminRoles } = await supabase
          .from("user_roles").select("user_id").eq("role", "admin");
        if (adminRoles) {
          for (const admin of adminRoles) {
            await supabase.from("notifications").insert({
              user_id: admin.user_id,
              title: "💰 Orientação Técnica Paga (R$ 30)",
              message: `Pagamento aprovado de R$ ${totalAmount.toFixed(2)}. Taxa retida: R$ ${platformFee.toFixed(2)}. Repasse: R$ ${doctorPayout.toFixed(2)}. Ref: ${externalRef}`,
              type: "payment_received",
              action_url: "/admin",
            });
          }
        }

        console.log(`✅ [orientacao-tecnica] R$ ${totalAmount} aprovado para ${externalRef} — split gravado`);
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "orientacao_tecnica", payment_status: payment.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    // === FERRAMENTAS DIAGNÓSTICAS (R$ 29,90) E COMBOS ===
    if (externalRef.startsWith("tool_") || externalRef.startsWith("tool-")) {
      const toolUserId = metadata.user_id || externalRef.split(":")[1] || null;
      if (payment.status === "approved" && toolUserId) {
        let toolId = externalRef.split(":")[0];
        if (toolId.startsWith("tool_")) toolId = toolId.replace("tool_", "");
        if (toolId.startsWith("tool-")) toolId = toolId.replace("tool-", "");
        
        let toolsToCredit = [toolId];
        if (toolId === "combo_tools") {
          toolsToCredit = ["cardiaco", "fundoscopia", "oximetria", "dermatoscopia", "mobilidade", "estetoscopio", "pulmonar", "tremor", "urine", "acuity", "gps"];
        }

        for (const tid of toolsToCredit) {
          const { error: pErr } = await supabase.from("purchased_tools").upsert({
            user_id: toolUserId,
            tool_id: tid,
            payment_id: String(payment.id),
          }, { onConflict: "user_id,tool_id" });
          if (pErr) console.error("[tool-purchase] Error crediting tool:", pErr);
        }

        await supabase.from("notifications").insert({
          user_id: toolUserId,
          title: `🎁 ${toolId === 'combo_tools' ? 'Combo de' : 'Nova'} Ferramenta Ativada`,
          message: `Pagamento aprovado. A ferramenta foi adicionada à sua conta!`,
          type: "tool_purchased",
          action_url: "/consultorio",
        });

        console.log(`✅ [tool-purchase] ${toolId} credited for ${toolUserId}`);
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "tools", payment_status: payment.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // === PLANOS UNIVERSAIS R$99/mês (paciente · médico · lojista) ===
    // external_reference: `plano_xxx:<user_id>:<ts>` (mp-checkout)
    const PLAN_SKUS = ["plano_paciente", "plano_lojista", ...DOCTOR_PLAN_SKUS];
    const refSku = externalRef.split(":")[0];
    const planSku = PLAN_SKUS.includes(String(metadata.sku))
      ? String(metadata.sku)
      : PLAN_SKUS.includes(refSku)
        ? refSku
        : null;

    if (planSku) {
      const planUserId = metadata.user_id || externalRef.split(":")[1] || null;

      // Registra toda cobrança de plano (1ª e mensais) no Dashboard Financeiro do admin
      const { error: planLogErr } = await supabase.from("payment_webhooks").insert({
        payment_id: String(payment.id),
        status: payment.status,
        amount: totalAmount,
        payer_email: payment.payer?.email || "unknown",
        raw_data: payment,
        action: `plan:${planSku}`,
        platform_fee: totalAmount,
        doctor_payout: 0,
        split_processed: payment.status === "approved",
      });
      if (planLogErr) console.error("[plan] payment_webhooks insert error:", planLogErr);
      const doctorPlanDef = doctorPlanBySku(planSku);
      // O valor aprovado precisa cobrir o preço do plano (Premium R$ 99 … Black R$ 1.500)
      const planPriceOk = !doctorPlanDef || Number(totalAmount || 0) + 0.009 >= doctorPlanDef.priceBrl;
      if (payment.status === "approved" && planUserId && !planPriceOk) {
        console.error(`[plan] ${planSku}: pagamento ${payment.id} de R$ ${totalAmount} abaixo do preço R$ ${doctorPlanDef?.priceBrl}; plano não ativado`);
        await supabase.from("audit_log").insert({
          action: "plan_blocked_amount_mismatch",
          table_name: "doctors",
          record_id: String(planUserId),
          new_data: { payment_id: String(payment.id), sku: planSku, paid_amount: totalAmount, expected_amount: doctorPlanDef?.priceBrl },
        });
      }
      if (payment.status === "approved" && planUserId && planPriceOk) {
        const now = new Date();
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const planName = doctorPlanDef
          ? `Plano Médico ${doctorPlanDef.name}`
          : planSku === "plano_lojista"
            ? "Plano Lojista"
            : "Plano Paciente";

        // Fonte de verdade para gating no app (useSubscription)
        const { error: subErr } = await supabase.from("subscriptions").upsert({
          user_id: planUserId,
          stripe_subscription_id: `mp_${payment.id}`,
          stripe_customer_id: `mp_${planUserId}`,
          product_id: planSku,
          price_id: planSku,
          status: "active",
          current_period_start: now.toISOString(),
          current_period_end: periodEnd.toISOString(),
          cancel_at_period_end: false,
          environment: "live",
          updated_at: now.toISOString(),
        }, { onConflict: "stripe_subscription_id" });
        if (subErr) console.error("[plan] subscriptions upsert error:", subErr);

        // Plano Médico VIP: reflete a assinatura paga no painel do médico e do admin
        if (doctorPlanDef) {
          const { data: doc } = await supabase
            .from("doctors").select("id, crm, user_id").eq("user_id", planUserId).maybeSingle();
          if (doc?.id) {
            // Plano exato (premium, ouro, platina, diamante, elite, black) — 0050 amplia o CHECK
            const tier = doctorPlanDef.key;
            const { data: existingMed } = await supabase
              .from("medical_subscriptions").select("id")
              .eq("doctor_id", doc.id).eq("plan_tier", tier).maybeSingle();
            const medPayload = {
              doctor_id: doc.id,
              plan_tier: tier,
              status: "active",
              amount: totalAmount || doctorPlanDef.priceBrl,
              mercadopago_subscription_id: String(payment.id),
              started_at: now.toISOString(),
              expires_at: periodEnd.toISOString(),
              updated_at: now.toISOString(),
            };
            const { error: medErr } = existingMed?.id
              ? await supabase.from("medical_subscriptions").update(medPayload).eq("id", existingMed.id)
              : await supabase.from("medical_subscriptions").insert(medPayload);
            if (medErr) console.error("[plan] medical_subscriptions error:", medErr);

            // Atualiza o plano do médico. Pagar NÃO aprova cadastro: CRM/KYC seguem na aprovação manual do admin.
            const { error: tierErr } = await supabase.from("doctors").update({
              plan_tier: tier,
              updated_at: now.toISOString()
            }).eq("id", doc.id);
            if (tierErr) console.error("[plan] doctors.plan_tier update error:", tierErr);

            // Nome e telefone vêm do perfil; o e-mail canônico vem da conta autenticada.
            const [{ data: docProfile }, { data: docAccount }] = await Promise.all([
              supabase.from("profiles").select("full_name, phone").eq("id", planUserId).maybeSingle(),
              supabase.auth.admin.getUserById(planUserId),
            ]);

            // Dispara aviso de boas-vindas VIP automático + aviso no celular do Dr. Edilson
            try {
              await supabase.functions.invoke("send-doctor-welcome-whatsapp", {
                body: {
                  phone: docProfile?.phone,
                  fullName: docProfile?.full_name || "Médico Prescritor",
                  email: docAccount?.user?.email,
                  crm: doc.crm,
                  planTier: tier,
                  actionType: "welcome_vip"
                }
              });
            } catch (notifyErr) {
              console.error("[plan] Error invoking send-doctor-welcome-whatsapp:", notifyErr);
            }
          }
        }

        // Controle de cobrança recorrente automática (cron plan-renewal-engine)
        const { data: existingHealth } = await supabase
          .from("health_subscriptions")
          .select("id")
          .eq("user_id", planUserId)
          .eq("plan_type", planSku)
          .maybeSingle();

        const healthPayload = {
          user_id: planUserId,
          plan_type: planSku,
          plan_name: planName,
          amount: totalAmount || 99,
          billing_cycle: "monthly",
          status: "active",
          payment_method: "mercadopago",
          external_subscription_id: String(payment.id),
          started_at: now.toISOString(),
          next_billing_at: periodEnd.toISOString(),
          expires_at: periodEnd.toISOString(),
          cancelled_at: null,
          updated_at: now.toISOString(),
        };
        if (existingHealth?.id) {
          await supabase.from("health_subscriptions").update(healthPayload).eq("id", existingHealth.id);
        } else {
          await supabase.from("health_subscriptions").insert(healthPayload);
        }

        // Comissão de indicação (afiliados) — 25% do 1º mês
        if (metadata.referrer_id) {
          try {
            await supabase.rpc("credit_affiliate_wallet", {
              _user_id: metadata.referrer_id,
              _amount: Math.round((totalAmount || 99) * 0.25 * 100) / 100,
            });
          } catch (e) {
            console.error("[plan] affiliate credit error:", e);
          }
        }

        await supabase.from("notifications").insert({
          user_id: planUserId,
          title: `✅ ${planName} ativado`,
          message: `Assinatura de R$ ${(totalAmount || 99).toFixed(2)}/mês confirmada. Renovação automática em ${periodEnd.toLocaleDateString("pt-BR")}.`,
          type: "subscription_active",
          action_url: "/dashboard",
        });

        console.log(`✅ [plan] ${planSku} ativado para ${planUserId} até ${periodEnd.toISOString()}`);
      }

      return new Response(
        JSON.stringify({ status: "processed", module: "universal_plan", plan: planSku, payment_status: payment.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Determine split rate — tabela oficial 2026:
    //   consultas/serviços médicos → 7% de taxa da plataforma (93% ao médico)
    //   Shopping / lojistas        → 5% de taxa da plataforma (95% ao lojista)
    const platformFeeRate = (isMarketplace || isCartPayment) ? 0.05 : 0.07;

    const platformFee = Math.round(totalAmount * platformFeeRate * 100) / 100;
    const doctorPayout = Math.round((totalAmount - platformFee) * 100) / 100;

    // Store webhook event
    const { error: insertError } = await supabase.from("payment_webhooks").insert({
      payment_id: String(payment.id),
      status: payment.status,
      amount: totalAmount,
      payer_email: payment.payer?.email || "unknown",
      raw_data: payment,
      action: action,
      platform_fee: platformFee,
      doctor_payout: doctorPayout,
      split_processed: payment.status === "approved",
    });

    if (insertError) {
      console.error("DB insert error:", insertError);
    }

    // Handle payment status — aceita `<uuid>` e `appointment:<uuid>` como referência da consulta
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const refTail = externalRef.startsWith("appointment:") ? externalRef.slice("appointment:".length) : externalRef;
    const candidateRef = refTail && uuidRe.test(refTail) ? refTail : null;
    const candidateMeta = metadata.appointment_id && uuidRe.test(metadata.appointment_id) ? metadata.appointment_id : null;
    const appointmentId = isCartPayment ? null : (candidateRef || candidateMeta);


    if (payment.status === "approved") {
      console.log(`✅ Payment ${paymentId} approved — R$ ${totalAmount} | Platform: R$ ${platformFee} | Payout: R$ ${doctorPayout}`);

      if (isCartPayment) {
        // === CART / MARKETPLACE PAYMENT ===
        // `cart-<user_id>-<ts>` (create-cart-payment) ou `cart:<cart_id>` (mp-checkout)
        const buyerId = metadata.buyer_id || metadata.user_id ||
          (externalRef.startsWith("cart-") ? externalRef.split("-")[1] : null);


        // Record escrow transaction for marketplace
        const { error: escrowErr } = await supabase.from("escrow_transactions").insert({
          patient_id: buyerId,
          amount: totalAmount,
          platform_fee: platformFee,
          vendor_payout: doctorPayout,
          type: "marketplace",
          status: "held",
        });
        if (escrowErr) console.error("Escrow insert error:", escrowErr);

        // Notify buyer
        if (buyerId) {
          await supabase.from("notifications").insert({
            user_id: buyerId,
            title: "Pagamento Confirmado ✅",
            message: `Seu pagamento de R$ ${totalAmount.toFixed(2)} foi confirmado! Seu pedido está sendo processado.`,
            type: "payment_confirmed",
            action_url: "/dashboard",
          });
        }

        // Process affiliate commissions for marketplace
        try {
          const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
          const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
          await fetch(`${supabaseUrl}/functions/v1/process-affiliate-commissions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${serviceKey}`,
            },
            body: JSON.stringify({
              buyer_id: buyerId,
              amount: platformFee, // Commission on platform fee
              transaction_id: externalRef,
              type: "marketplace",
            }),
          });
        } catch (affErr) {
          console.error("[Webhook] Affiliate commission error:", affErr);
        }
      } else if (appointmentId) {
        // === CONSULTATION PAYMENT ===
        // 0. O valor aprovado precisa cobrir ao menos a consulta oficial mais barata; o valor gravado na consulta
        //    (appointments.amount) é escrito pelo paciente e nunca serve de referência.
        const { data: pre } = await supabase
          .from("appointments")
          .select("id")
          .eq("id", appointmentId)
          .maybeSingle();
        const coverage = paymentCoversConsultation(totalAmount, await getPaymentServices(supabase));
        if (!pre || !coverage.ok) {
          console.error(`[Webhook] Pagamento ${paymentId} de R$ ${totalAmount} NÃO confirma a consulta ${appointmentId} (mínimo R$ ${coverage.expected})`);
          await supabase.from("audit_log").insert({
            action: "payment_blocked_amount_mismatch",
            table_name: "appointments",
            record_id: String(appointmentId),
            new_data: { payment_id: String(payment.id), paid_amount: totalAmount, expected_amount: coverage.expected, found: Boolean(pre) },
          });
          return new Response(JSON.stringify({ status: "amount_mismatch", appointment_id: appointmentId }), {
            status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // 1. Update appointment status
        const { error: updateErr } = await supabase
          .from("appointments")
          .update({ payment_status: "paid", status: "confirmed" })
          .eq("id", appointmentId);

        if (updateErr) console.error("Appointment update error:", updateErr);

        // 2. Fetch appointment details
        const { data: appt } = await supabase
          .from("appointments")
          .select("patient_id, doctor_id, scheduled_at, amount, type")
          .eq("id", appointmentId)
          .single();

        if (appt) {
          // 2b. Auto-create medical record for the appointment
          const { error: mrErr } = await supabase.from("medical_records").insert({
            patient_id: appt.patient_id,
            doctor_id: appt.doctor_id,
            appointment_id: appointmentId,
          });
          if (mrErr) console.error("Medical record insert error:", mrErr);

          // 2c. Registra em consultations e payments para a contabilidade da plataforma
          const { data: consultationRow } = await supabase.from("consultations").upsert({
            appointment_id: appointmentId,
            patient_id: appt.patient_id,
            doctor_id: appt.doctor_id,
            status: "scheduled",
            modality: appt.type === "chat" ? "chat" : "video",
            created_at: new Date().toISOString(),
          }, { onConflict: "appointment_id" }).select("id").maybeSingle();

          await supabase.from("payments").upsert({
            mp_payment_id: String(payment.id),
            consultation_id: consultationRow?.id || null,
            patient_id: appt.patient_id,
            doctor_id: appt.doctor_id,
            gross_amount: totalAmount,
            platform_fee_pct: 7.00,
            platform_fee_amount: platformFee,
            doctor_net_amount: doctorPayout,
            status: "paid",
            payment_method: "mercadopago",
            paid_at: new Date().toISOString(),
          }, { onConflict: "mp_payment_id" }).then(({ error }: { error?: any }) => error && console.warn("[consultation] payments upsert", error.message));

          // 3. Record escrow transaction for revenue tracking
          const { error: escrowErr } = await supabase.from("escrow_transactions").insert({
            patient_id: appt.patient_id,
            doctor_id: appt.doctor_id,
            appointment_id: appointmentId,
            amount: totalAmount,
            platform_fee: platformFee,
            doctor_payout: doctorPayout,
            type: "consultation",
            status: "held",
          });
          if (escrowErr) console.error("Escrow insert error:", escrowErr);

          // 4. Notify PATIENT — payment confirmed
          await supabase.from("notifications").insert({
            user_id: appt.patient_id,
            title: "Pagamento Confirmado ✅",
            message: `Seu pagamento de R$ ${totalAmount.toFixed(2)} foi confirmado. Sua consulta está agendada!`,
            type: "payment_confirmed",
            action_url: "/dashboard",
          });

          // 4b. Viral loop — WhatsApp pós-orientação com Planta-Coins + link de indicação
          try {
            const coinsEarned = Math.max(15, Math.floor(totalAmount / 2));
            // Credit coins atomically (best-effort)
            await supabase.rpc("increment_planta_coins", {
              _user_id: appt.patient_id,
              _coins: coinsEarned,
            });

            const { data: patientForViral } = await supabase
              .from("profiles")
              .select("full_name, phone")
              .eq("id", appt.patient_id)
              .single();

            const firstName = (patientForViral?.full_name || "").split(" ")[0] || "amigo(a)";
            const whatsappRaw = (patientForViral as any)?.phone as string | undefined;
            const phone = whatsappRaw ? whatsappRaw.replace(/\D/g, "") : null;

            if (phone && phone.length >= 10) {
              // Garante código curto único de indicação (6 chars) via SQL function
              let refCode: string | null = null;
              try {
                const { data: codeData } = await supabase.rpc("ensure_referral_code", { _user_id: appt.patient_id });
                refCode = (codeData as string) || null;
              } catch (codeErr) {
                console.error("[viral-loop] ensure_referral_code failed:", codeErr);
              }
              const refSlug = refCode || appt.patient_id;
              const refLink = `https://plantayraiz.com.br/?ref=${refSlug}`;
              const viralMsg =
                `Olá ${firstName}! 🌿\n\n` +
                `Seu pagamento foi confirmado com sucesso!\n` +
                `Você ganhou *${coinsEarned} Planta-Coins* 🪙 que valem desconto no Shopping.\n\n` +
                `💚 *Indique um amigo e ganhe +20 coins extras* (ele ganha R$5 de desconto):\n` +
                `${refLink}\n\n` +
                `Compartilhe pelo WhatsApp e transforme outras vidas com cannabis medicinal!`;

              const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
              const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
              await fetch(`${supabaseUrl}/functions/v1/evolution-api-proxy`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${serviceKey}`,
                },
                body: JSON.stringify({ phone, message: viralMsg }),
              }).catch((err) => console.error("[viral-loop] evolution dispatch error:", err));

              console.log(`[viral-loop] sent to ${phone.slice(0, 4)}*** — ${coinsEarned} coins`);
            }
          } catch (viralErr) {
            console.error("[viral-loop] non-fatal:", viralErr);
          }

          // 5. Notify DOCTOR — new confirmed consultation
          const { data: doctorRecord } = await supabase
            .from("doctors")
            .select("user_id")
            .eq("id", appt.doctor_id)
            .single();

          if (doctorRecord) {
            const { data: patientProfile } = await supabase
              .from("profiles")
              .select("full_name")
              .eq("id", appt.patient_id)
              .single();

            const patientName = patientProfile?.full_name || "Paciente";
            const scheduledDate = appt.scheduled_at
              ? new Date(appt.scheduled_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
              : "a definir";

            await supabase.from("notifications").insert({
              user_id: doctorRecord.user_id,
              title: "Nova Consulta Confirmada 🩺",
              message: `${patientName} confirmou pagamento de R$ ${totalAmount.toFixed(2)}. Consulta em ${scheduledDate}. Seus honorários: R$ ${doctorPayout.toFixed(2)}`,
              type: "consultation_confirmed",
              action_url: "/dashboard-medico",
            });

            // 5b. WhatsApp e E-mail (Hostinger) imediatos ao médico escolhido (sem nome do paciente nem dado de saúde)
            const { data: docProfile } = await supabase.from("profiles").select("full_name, phone").eq("id", doctorRecord.user_id).maybeSingle();
            const docPhone = String((docProfile as any)?.phone || "");
            const docName = (docProfile as any)?.full_name || "Doutor(a)";
            const doctorMsg = buildDoctorConsultationMessage({ doctorName: docName });
            if (docPhone) {
              await notifyRecipientOnce(supabase, {
                key: `appointment:${appointmentId}:doctor:${appt.doctor_id}:whatsapp`,
                phone: docPhone,
                service: "Aviso ao médico (WhatsApp) — consulta paga",
                text: doctorMsg,
              });
            }
            try {
              const { data: docAuth } = await supabase.auth.admin.getUserById(doctorRecord.user_id);
              const docEmail = docAuth?.user?.email || "";
              if (docEmail) {
                await notifyRecipientEmailOnce(supabase, {
                  key: `appointment:${appointmentId}:doctor:${appt.doctor_id}:email`,
                  email: docEmail,
                  doctorName: docName,
                  service: "Aviso ao médico (E-mail Hostinger) — consulta paga",
                  consultorioUrl: `https://www.plantayraiz.com.br/consultorio?appointment=${appointmentId}`,
                });
              }
            } catch (emailErr) {
              console.error("[mercadopago-webhook] doctor email notify", emailErr);
            }

            console.log(`📩 Doctor ${doctorRecord.user_id} notified — payout R$ ${doctorPayout.toFixed(2)}`);
            // Convite com prazo de 5 min; sem aceite, o sweep transfere (assinante → online) e avisa o paciente.
            try {
              await supabase.functions.invoke("consultation-offer", { body: { action: "dispatch", appointment_id: appointmentId } });
            } catch (err) { console.error("[consultation-offer] dispatch", err); }
          }

          // 6. Schedule NPS — create a pending notification for after consultation
          if (appt.scheduled_at) {
            const consultEnd = new Date(appt.scheduled_at);
            consultEnd.setMinutes(consultEnd.getMinutes() + 35);

            await supabase.from("notifications").insert({
              user_id: appt.patient_id,
              title: "Como foi sua consulta? ⭐",
              message: "Avalie seu atendimento e ajude-nos a melhorar! Sua opinião é muito importante.",
              type: "nps_request",
              action_url: `/nps?consultation=${appointmentId}&doctor=${appt.doctor_id}`,
              metadata: {
                appointment_id: appointmentId,
                doctor_id: appt.doctor_id,
                nps_scheduled_for: consultEnd.toISOString(),
              },
            });
          }

          // 7. Credit Planta-Coins welcome bonus (50 coins)
          await supabase.from("notifications").insert({
            user_id: appt.patient_id,
            title: "🪙 +50 Planta-Coins!",
            message: "Bônus de boas-vindas creditado! Use seus coins para descontos e benefícios exclusivos.",
            type: "planta_coin_bonus",
            action_url: "/dashboard",
            metadata: { coins: 50, reason: "welcome_bonus" },
          });

          // 8. Process Affiliate Commissions (3-Level MLM)
          try {
            const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
            const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
            const affiliateResp = await fetch(
              `${supabaseUrl}/functions/v1/process-affiliate-commissions`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${serviceKey}`,
                },
                body: JSON.stringify({
                  buyer_id: appt.patient_id,
                  amount: doctorPayout,
                  transaction_id: appointmentId,
                  type: "consultation",
                }),
              }
            );
            const affiliateResult = await affiliateResp.json();
            console.log(`[Webhook] Affiliate commissions:`, JSON.stringify(affiliateResult));
          } catch (affErr) {
            console.error("[Webhook] Affiliate commission error:", affErr);
          }
        }
      }

      // 9. Notify admins for ALL approved payments
      const { data: adminRoles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");

      if (adminRoles) {
        for (const admin of adminRoles) {
          await supabase.from("notifications").insert({
            user_id: admin.user_id,
            title: "💰 Pagamento Recebido",
            message: `R$ ${totalAmount.toFixed(2)} — Taxa plataforma: R$ ${platformFee.toFixed(2)} | ${isCartPayment ? "Marketplace" : "Consulta"}: R$ ${doctorPayout.toFixed(2)}`,
            type: "payment_received",
            action_url: "/admin-master",
          });
        }
      }
    } else if (payment.status === "rejected") {
      console.log(`❌ Payment ${paymentId} rejected`);
      if (appointmentId) {
        await supabase
          .from("appointments")
          .update({ payment_status: "rejected" })
          .eq("id", appointmentId);

        const { data: appt } = await supabase
          .from("appointments")
          .select("patient_id")
          .eq("id", appointmentId)
          .single();

        if (appt) {
          await supabase.from("notifications").insert({
            user_id: appt.patient_id,
            title: "Pagamento Não Aprovado ❌",
            message: "Seu pagamento não foi aprovado. Tente novamente ou use outro método de pagamento.",
            type: "payment_failed",
            action_url: `/pagamento?appointment=${appointmentId}`,
          });
        }
      }
    } else if (payment.status === "pending") {
      console.log(`⏳ Payment ${paymentId} pending`);
      if (appointmentId) {
        await supabase
          .from("appointments")
          .update({ payment_status: "pending" })
          .eq("id", appointmentId);
      }
    }

    return new Response(JSON.stringify({ status: "processed", payment_status: payment.status }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
