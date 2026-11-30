import { NextResponse } from 'next/server';
import {
  getCurrentAccount,
  requireRole,
  toErrorResponse,
} from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { randomBytes } from 'node:crypto';

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const { data } = await ctx.supabase
      .from('scheduling_booking_pages')
      .select('*')
      .eq('account_id', ctx.accountId)
      .maybeSingle();

    return NextResponse.json({
      page: data ?? null,
      url: data?.token
        ? `${process.env.NEXT_PUBLIC_SITE_URL || ''}/agenda/${data.token}`
        : null,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin');
    const body = await request.json().catch(() => ({}));
    const db = supabaseAdmin();

    const { data: existing } = await db
      .from('scheduling_booking_pages')
      .select('token')
      .eq('account_id', ctx.accountId)
      .maybeSingle();

    const token =
      body.regenerateToken || !existing?.token
        ? randomBytes(18).toString('base64url')
        : existing.token;

    const payload: Record<string, unknown> = {
      account_id: ctx.accountId,
      token,
      title: String(body.title || 'Agende seu atendimento').trim(),
      subtitle: body.subtitle ? String(body.subtitle).trim() : null,
      welcome_message: body.welcome_message
        ? String(body.welcome_message).trim()
        : null,
      primary_color: String(body.primary_color || '#2563eb'),
      show_prices: body.show_prices !== false,
      show_staff_picker: body.show_staff_picker !== false,
      is_active: body.is_active !== false,
    };

    const { data, error } = await db
      .from('scheduling_booking_pages')
      .upsert(payload, { onConflict: 'account_id' })
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(
      {
        page: data,
        url: `${process.env.NEXT_PUBLIC_SITE_URL || ''}/agenda/${data.token}`,
      },
      { status: 201 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
