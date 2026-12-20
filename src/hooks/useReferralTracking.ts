import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

const REFERRAL_COOKIE_KEY = "plr_ref_id";
const REFERRAL_COOKIE_DAYS = 30;
const PARTNER_REFERRAL_COOKIE_KEY = "plr_partner_ref";
const PARTNER_REFERRAL_LOCAL_KEY = "plr_partner_ref";

/**
 * Hook to capture referral code from URL and store in cookie.
 * On signup, links the new user to their referrer's tree.
 */
export function useReferralTracking() {
  const [searchParams] = useSearchParams();

  useEffect(() => {
    // Capture ref from URL (?ref=CODE or ?ref_id=CODE or ?referral=CODE or ?ref_code=CODE or ?indicacao=CODE)
    const refCode =
      searchParams.get("ref") ||
      searchParams.get("ref_id") ||
      searchParams.get("referral") ||
      searchParams.get("ref_code") ||
      searchParams.get("indicacao");
    if (refCode) {
      setCookie(REFERRAL_COOKIE_KEY, refCode, REFERRAL_COOKIE_DAYS);
      console.log(`[Referral] Captured ref code: ${refCode}`);
      const partnerCode = /^[A-Z0-9_-]{2,32}$/i.test(refCode.trim())
        ? refCode.trim().toUpperCase()
        : null;
      if (partnerCode) {
        setCookie(PARTNER_REFERRAL_COOKIE_KEY, partnerCode, REFERRAL_COOKIE_DAYS);
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(PARTNER_REFERRAL_LOCAL_KEY, JSON.stringify({
            code: partnerCode,
            expiresAt: Date.now() + REFERRAL_COOKIE_DAYS * 864e5,
          }));
        }
        trackPartnerReferralClick(partnerCode, partnerAudienceForPath(window.location.pathname));
      }
    }
  }, [searchParams]);
}

/**
 * The Supabase query builder only implements then(), not catch(): calling .catch()
 * on it throws and takes the page down. Never let click tracking break navigation.
 */
export function trackPartnerReferralClick(partnerCode: string, audience: "medico" | "paciente"): void {
  try {
    void supabase
      .rpc("track_partner_referral_click" as any, { p_code: partnerCode, p_audience: audience } as any)
      .then(undefined, () => undefined);
  } catch {
    // tracking is best-effort
  }
}

/**
 * /medico-cadastro-gratis redirects to /cadastro-profissional before this hook's
 * effect runs, so both paths count as a doctor click.
 */
export function partnerAudienceForPath(pathname: string): "medico" | "paciente" {
  return pathname.startsWith("/medico-cadastro-gratis") || pathname.startsWith("/cadastro-profissional")
    ? "medico"
    : "paciente";
}

/**
 * Get the stored referral code from cookie
 */
export function getReferralCode(): string | null {
  return getCookie(REFERRAL_COOKIE_KEY);
}

export function getPartnerReferralCode(): string | null {
  const cookie = getCookie(PARTNER_REFERRAL_COOKIE_KEY);
  if (cookie) return cookie.toUpperCase();
  if (typeof localStorage === "undefined") return null;
  try {
    const stored = JSON.parse(localStorage.getItem(PARTNER_REFERRAL_LOCAL_KEY) || "null");
    if (stored?.code && Number(stored.expiresAt) > Date.now()) return String(stored.code).toUpperCase();
  } catch {
    localStorage.removeItem(PARTNER_REFERRAL_LOCAL_KEY);
  }
  return null;
}

export async function persistPartnerReferralOnAccount(newUserId: string, partnerOverride?: string): Promise<void> {
  const partnerCode = (partnerOverride || getPartnerReferralCode())?.trim().toUpperCase() || null;
  if (!partnerCode) return;
  await supabase
    .from("profiles")
    .update({ partner_referral_code: partnerCode } as any)
    .eq("id", newUserId)
    .is("partner_referral_code", null);
  await supabase
    .from("doctors")
    .update({ partner_referral_code: partnerCode } as any)
    .eq("user_id", newUserId)
    .is("partner_referral_code", null);
}

/**
 * After signup, link the new user to their referrer tree.
 * Call this after successful auth.signUp().
 */
export async function linkReferralOnSignup(newUserId: string, refOverride?: string, partnerOverride?: string) {
  const partnerCode = (partnerOverride || getPartnerReferralCode())?.trim().toUpperCase() || null;
  if (partnerCode) {
    await supabase
      .from("profiles")
      .update({ partner_referral_code: partnerCode } as any)
      .eq("id", newUserId)
      .is("partner_referral_code", null);
    await supabase
      .from("doctors")
      .update({ partner_referral_code: partnerCode } as any)
      .eq("user_id", newUserId)
      .is("partner_referral_code", null);
  }
  // refOverride: código guardado no cadastro (o login pode acontecer em outro aparelho, sem o cookie).
  const refCode = refOverride || getReferralCode();
  if (!refCode) return;

  const cleanRef = refCode.trim();

  try {
    // 1. Case-insensitive search by exact code or ilike
    let { data: referrer } = await supabase
      .from("referral_links")
      .select("user_id, referred_by")
      .ilike("code", cleanRef)
      .maybeSingle();

    // 2. Fallback: If not found, try matching by code suffix (e.g. 5WQ65M).
    // Legacy prefixes (PRZ-, PLANTA-, PLR-) all map to the same persisted code.
    if (!referrer) {
      const codeSuffix = stripReferralPrefix(cleanRef);
      if (codeSuffix.length >= 4) {
        const { data: fallbackRef } = await supabase
          .from("referral_links")
          .select("user_id, referred_by")
          .ilike("code", `%${codeSuffix}`)
          .maybeSingle();
        referrer = fallbackRef;
      }
    }

    // 3. Fallback: Check if cleanRef is a direct UUID (user_id or doctor_id)
    if (!referrer && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanRef)) {
      const { data: byUser } = await supabase
        .from("referral_links")
        .select("user_id, referred_by")
        .eq("user_id", cleanRef)
        .maybeSingle();
      if (byUser) {
        referrer = byUser;
      } else {
        const { data: doc } = await supabase
          .from("doctors")
          .select("user_id")
          .eq("id", cleanRef)
          .maybeSingle();
        if (doc?.user_id) {
          const { data: byDocUser } = await supabase
            .from("referral_links")
            .select("user_id, referred_by")
            .eq("user_id", doc.user_id)
            .maybeSingle();
          referrer = byDocUser;
        }
      }
    }

    if (!referrer) {
      console.log("[Referral] Code captured but no DB referrer row found:", cleanRef);
      // Still ensure the new user gets their own persisted code (server-generated).
      await supabase.rpc("ensure_referral_code", { _user_id: newUserId });
      return;
    }

    const level1 = referrer.user_id;

    // Find level 2 (referrer's referrer)
    let level2: string | null = null;
    let level3: string | null = null;

    if (referrer.referred_by) {
      level2 = referrer.referred_by;

      const { data: l2Ref } = await supabase
        .from("referral_links")
        .select("referred_by")
        .eq("user_id", referrer.referred_by)
        .maybeSingle();

      if (l2Ref?.referred_by) {
        level3 = l2Ref.referred_by;
      }
    }

    // Ensure the new user gets their own persisted code (server-generated, canonical store)
    await supabase.rpc("ensure_referral_code", { _user_id: newUserId });

    // Link the referral tree on the existing persisted row
    await supabase.from("referral_links").update({
      referred_by: level1,
      level1_referrer: level1,
      level2_referrer: level2,
      level3_referrer: level3,
    }).eq("user_id", newUserId);

    // Update profiles.referred_by
    await supabase
      .from("profiles")
      .update({ referred_by: level1 } as any)
      .eq("id", newUserId);

    // Clear cookie after successful link
    setCookie(REFERRAL_COOKIE_KEY, "", -1);
    console.log(`[Referral] Linked ${newUserId} → L1:${level1} L2:${level2} L3:${level3}`);
  } catch (error) {
    console.error("[Referral] Error linking referral:", error);
  }
}

/** Legacy prefixes (PRZ-, PLANTA-, PLR-) all map to the same persisted code. */
export function stripReferralPrefix(code: string): string {
  return code.trim().replace(/^(PLANTA-|PLR-|PRZ-)/i, "");
}

function setCookie(name: string, value: string, days: number) {
  if (typeof document === "undefined") return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}
