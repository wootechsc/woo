import { createServerClient } from "@supabase/ssr";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { resolveSupabaseConnection } from "@/lib/tenancy/tenant-resolver";

export const runtime = "nodejs";

type LoginPayload = { email?: unknown; password?: unknown };

export async function POST(request: NextRequest) {
  let payload: LoginPayload;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Dados de login inválidos." }, { status: 400 });
    }
    payload = body;
  } catch {
    return NextResponse.json({ error: "Dados de login inválidos." }, { status: 400 });
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!email || !password) {
    return NextResponse.json({ error: "E-mail e senha são obrigatórios." }, { status: 400 });
  }

  const { url, anonKey } = await resolveSupabaseConnection(request.headers.get("host") ?? request.nextUrl.host);

  let response = NextResponse.json({ ok: true });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const code = (error as { code?: string }).code ?? "";
    const msg = error.message ?? "";
    if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) {
      return NextResponse.json(
        { error: "E-mail ainda não confirmado. Verifique sua caixa de entrada ou solicite um novo link." },
        { status: 403 },
      );
    }
    if (error.status === 429 || code === "over_request_rate_limit") {
      return NextResponse.json(
        { error: "Muitas tentativas de login. Aguarde alguns instantes e tente novamente." },
        { status: 429 },
      );
    }
    if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) {
      return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });
    }
    console.error("[POST /api/auth/login] signInWithPassword error:", {
      status: error.status,
      code,
      message: msg,
    });
    return NextResponse.json(
      { error: "Não foi possível autenticar no servidor. Tente novamente." },
      { status: error.status && error.status >= 400 ? error.status : 401 },
    );
  }

  let landingPath = "/dashboard";
  if (authData?.user && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createAdminClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: platformMember } = await admin
      .from("platform_members")
      .select("role")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (platformMember?.role === "mega_admin") landingPath = "/platform";
  }

  const authCookies = response.cookies.getAll();
  response = NextResponse.json({ ok: true, landingPath });
  authCookies.forEach((cookie) => response.cookies.set(cookie));
  response.cookies.delete("woodesk-mock-auth");
  return response;
}
