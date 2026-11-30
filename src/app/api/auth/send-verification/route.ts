// ============================================================
// POST /api/auth/send-verification
//
// Sends a custom account-creation confirmation email via Resend.
// Called by the signup page after a successful Supabase signup.
//
// This route is public (no auth required) — the user just created
// an account and doesn't have a session yet. We rate-limit by email
// address to prevent abuse.
// ============================================================

import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  sendSignupConfirmation,
  type SignupConfirmationParams,
} from "@/lib/email/service";
import { getT } from "@/lib/i18n/translate";
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from "@/lib/rate-limit";

const t = getT("Api");

/** How long the verification link stays valid. */
const VERIFICATION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24h

interface VerificationTokenRow {
  id: string;
  email: string;
  token_hash: string;
  expires_at: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: unknown; fullName?: unknown }
      | null;

    const email = body?.email;
    if (typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { error: t("auth.emailInvalid") },
        { status: 400 },
      );
    }

    const fullName = typeof body?.fullName === "string" ? body.fullName : undefined;

    // Rate limit: 3 requests per 15 min per email
    const limit = checkRateLimit(
      `email:verify:${email.toLowerCase()}`,
      RATE_LIMITS.emailVerify,
    );
    if (!limit.success) return rateLimitResponse(limit);

    const supabase = getSupabaseAdmin();

    // Check if this email is already registered and verified
    const { data: existingUser, error: lookupError } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("email", email)
      .maybeSingle();

    if (lookupError) {
      console.error("[POST /api/auth/send-verification] lookup error:", lookupError);
      return NextResponse.json(
        { error: t("internal") },
        { status: 500 },
      );
    }

    // Generate a verification token
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const expiresAt = new Date(Date.now() + VERIFICATION_EXPIRY_MS);

    // Store the token hash in the database
    const { error: insertError } = await supabase
      .from("email_verification_tokens")
      .insert({
        email: email.toLowerCase(),
        token_hash: tokenHash,
        full_name: fullName ?? null,
        expires_at: expiresAt.toISOString(),
      } as never);

    if (insertError) {
      console.error("[POST /api/auth/send-verification] insert error:", insertError);
      return NextResponse.json(
        { error: t("internal") },
        { status: 500 },
      );
    }

    // Build the verification URL
    const env = process.env;
    const origin = (request.headers.get("origin") || env.NEXT_PUBLIC_SITE_URL || env.SITE_URL || "https://woochat.wootech.com.br").replace(/\/+$/, "");
    const verifyUrl = `${origin}/verify-email?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;

    // Send the email
    const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || "Wootech CRM";
    const result = await sendSignupConfirmation(email, {
      fullName: fullName || email.split("@")[0],
      confirmUrl: verifyUrl,
      brandName,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: t("email.sendFailed") },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[POST /api/auth/send-verification] unexpected error:", err);
    return NextResponse.json(
      { error: t("internal") },
      { status: 500 },
    );
  }
}