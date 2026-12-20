// Etapas do cadastro que precisam de sessão (03/12/2026, confirmação de e-mail ligada).
// Com a confirmação de e-mail, o cadastro termina SEM sessão. O que antes era gravado logo após o
// signUp (aceite do TCLE, dados da farmácia/importadora, vínculo de indicação) vai junto com a conta
// em user_metadata.pending_signup e é gravado no primeiro login, com as permissões do próprio usuário.
// Se já houver sessão no cadastro (confirmação desligada), grava na hora, como antes.
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { linkReferralOnSignup } from "@/hooks/useReferralTracking";

export const PENDING_SIGNUP_KEY = "pending_signup";

export interface PendingSignup {
  v: 1;
  tcle?: { version: string; accepted_at: string; checks: Record<string, unknown>; user_agent: string | null };
  ref?: string | null;
  partnerRef?: string | null;
  profile?: Record<string, string | null>;
  vendor?: Record<string, unknown>;
  importer?: Record<string, unknown>;
}

async function tcleHash(userId: string, at: string, version: string): Promise<string> {
  try {
    const bytes = new TextEncoder().encode(`TCLE_${userId}_${at}_v${version}`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `sha256_fallback_${Date.now()}`;
  }
}

/** Grava as etapas pendentes. Idempotente: não duplica TCLE, loja ou importadora. */
export async function runPendingSignup(userId: string, p: PendingSignup): Promise<{ vendorFailed: boolean; importerFailed: boolean }> {
  const db = supabase as any;
  let vendorFailed = false;
  let importerFailed = false;

  if (p.profile && Object.keys(p.profile).length) {
    await db.from("profiles").update(p.profile).eq("id", userId);
  }

  if (p.importer) {
    const { data: has } = await db.from("partner_importers").select("id").eq("user_id", userId).limit(1);
    if (!has?.length) {
      const { error } = await db.from("partner_importers").insert({ ...p.importer, user_id: userId });
      if (error) { console.warn("[partner_importers insert]", error); importerFailed = true; }
    }
  }

  if (p.vendor) {
    const { data: has } = await db.from("vendors").select("id").eq("user_id", userId).limit(1);
    if (!has?.length) {
      const { error } = await db.from("vendors").insert({ ...p.vendor, user_id: userId });
      if (error) { console.warn("[vendors insert]", error); vendorFailed = true; }
    }
  }

  if (p.tcle) {
    const { data: has } = await db.from("tcle_consents").select("id").eq("user_id", userId).eq("version", p.tcle.version).limit(1);
    if (!has?.length) {
      await db.from("tcle_consents").insert({
        user_id: userId,
        version: p.tcle.version,
        accepted_at: p.tcle.accepted_at,
        hash: await tcleHash(userId, p.tcle.accepted_at, p.tcle.version),
        checks: p.tcle.checks,
        user_agent: p.tcle.user_agent,
      });
    }
  }

  try {
    if (p.partnerRef) {
      await linkReferralOnSignup(userId, p.ref ?? undefined, p.partnerRef);
    } else {
      await linkReferralOnSignup(userId, p.ref ?? undefined);
    }
  } catch (e) {
    console.warn("[pending-signup] referral", e);
  }

  return { vendorFailed, importerFailed };
}

const running = new Set<string>();

/** Chamado pelo AccountProvider ao confirmar a identidade: conclui o cadastro uma única vez. */
export async function finishPendingSignup(user: User): Promise<void> {
  const pending = user.user_metadata?.[PENDING_SIGNUP_KEY] as PendingSignup | null | undefined;
  if (!pending || pending.v !== 1 || running.has(user.id)) return;
  running.add(user.id);
  try {
    await runPendingSignup(user.id, pending);
    await supabase.auth.updateUser({ data: { [PENDING_SIGNUP_KEY]: null } });
  } catch (e) {
    console.warn("[pending-signup]", e);
  } finally {
    running.delete(user.id);
  }
}
