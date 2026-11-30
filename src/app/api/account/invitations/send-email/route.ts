// ============================================================
// POST /api/account/invitations/send-email
//
// Sends an invitation email via Resend after an admin creates
// an invite link. Called by the Members tab after the invite
// is created.
// ============================================================

import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { getT } from "@/lib/i18n/translate";
import {
  sendInviteMember,
} from "@/lib/email/service";

const t = getT("Api");

interface RequestBody {
  inviteId?: unknown;
  inviteeEmail?: unknown;
  inviteUrl?: unknown;
  role?: unknown;
  expiresInDays?: unknown;
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole("admin");

    const body = (await request.json().catch(() => null)) as RequestBody | null;

    const inviteeEmail = body?.inviteeEmail;
    if (typeof inviteeEmail !== "string" || !inviteeEmail.includes("@")) {
      return NextResponse.json(
        { error: t("account.invitations.emailInvalid") },
        { status: 400 },
      );
    }

    const inviteUrl = body?.inviteUrl;
    if (typeof inviteUrl !== "string" || !inviteUrl) {
      return NextResponse.json(
        { error: t("account.invitations.urlRequired") },
        { status: 400 },
      );
    }

    const role = body?.role;
    const validRoles = ["admin", "agent", "viewer"];
    if (typeof role !== "string" || !validRoles.includes(role)) {
      return NextResponse.json(
        { error: t("account.invitations.roleInvalid") },
        { status: 400 },
      );
    }

    const expiresInDays =
      typeof body?.expiresInDays === "number" ? body.expiresInDays : 7;

    const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || "Wootech CRM";
    const result = await sendInviteMember(inviteeEmail, {
      inviterName: ctx.account.name,
      accountName: ctx.account.name,
      role,
      inviteUrl,
      brandName,
      expiresInDays,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: t("account.invitations.emailSendFailed") },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
