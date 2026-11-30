"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MessageSquare,
  Zap,
  Bot,
  Mail,
  BarChart3,
  Users,
  Lock,
  ArrowRight,
} from "lucide-react";

import { disableMockMode } from "@/lib/mock/mock-data";
import { WooChatLogo } from "@/components/brand/wootech-logo";
import { ModeToggle } from "@/components/layout/mode-toggle";
import { PwaBootstrap } from "@/components/pwa/pwa-bootstrap";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const searchParams = useSearchParams();
  const inviteToken = searchParams.get("invite");
  const t = useTranslations("LoginPage");

  const linkError = searchParams.get("error");
  const linkErrorMessage =
    linkError === "link_expired"
      ? t("linkExpired")
      : linkError === "link_invalid"
        ? t("linkInvalid")
        : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    let landingPath: string | undefined;

    try {
      disableMockMode();

      const loginResponse = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const loginData = (await loginResponse.json()) as {
        error?: string;
        landingPath?: string;
      };
      if (!loginResponse.ok) {
        setError(loginData.error || "Não foi possível entrar.");
        setLoading(false);
        return;
      }
      landingPath = loginData.landingPath;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro na conexão com o servidor");
      setLoading(false);
      return;
    }

    const destination = inviteToken
      ? `/join/${encodeURIComponent(inviteToken)}`
      : landingPath || "/dashboard";
    window.location.href = destination;
  };

  return (
    <div className="relative min-h-[100svh] w-full overflow-x-hidden bg-background selection:bg-primary/20 lg:grid lg:grid-cols-12">
      {/* Background Decorative Ambient Shapes (Orange Wave Accents) */}
      <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-gradient-to-br from-[#FF7A00] to-[#FFA85C] opacity-20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 w-[30rem] h-[30rem] rounded-full bg-gradient-to-tl from-[#FF6A00] to-[#FF944D] opacity-15 blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 -right-24 w-72 h-72 rounded-full bg-orange-400/10 blur-2xl" />

      {/* Mode toggle floating top right */}
      <div className="absolute top-4 right-4 z-20">
        <ModeToggle />
      </div>

      {/* LEFT COLUMN: Hero / Features / Value Proposition */}
      <div className="relative z-10 flex flex-col justify-between p-5 sm:p-10 lg:col-span-7 lg:p-14 xl:p-16">
        {/* Brand Header */}
        <div className="pt-2">
          <Link
            href="/"
            className="group inline-flex items-center transition-transform hover:scale-[1.02]"
          >
            <div className="relative">
              {/* Subtle ambient warm glow on hover */}
              <div className="absolute -inset-3 rounded-2xl bg-gradient-to-r from-[#FF7A00]/20 to-transparent blur-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
              <WooChatLogo
                variant="horizontal"
                size="2xl"
                showTagline={true}
                className="relative"
              />
            </div>
          </Link>
        </div>

        {/* Hero Pitch */}
        <div className="my-8 max-w-2xl lg:my-auto">
          <h1 className="text-3xl font-black leading-[1.12] tracking-tight text-foreground sm:text-4xl lg:text-5xl">
            Converse, atenda,
            <br />
            automatize e{" "}
            <span className="text-[#FF6A00] relative inline-block">
              venda mais.
              <svg
                className="absolute -bottom-1 left-0 w-full h-2 text-[#FF6A00]/40 -z-10"
                viewBox="0 0 100 20"
                preserveAspectRatio="none"
              >
                <path
                  d="M0 10 Q 50 20 100 10"
                  stroke="currentColor"
                  strokeWidth="6"
                  fill="none"
                />
              </svg>
            </span>
          </h1>

          <p className="mt-4 sm:mt-5 text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl">
            O WooChat é o seu hub completo de conversas, comunicação e automação.
            Mais eficiência, mais leads, mais resultados.
          </p>

          {/* 6 Feature Badges Grid */}
          <div className="mt-8 hidden grid-cols-1 gap-5 sm:grid sm:grid-cols-2 sm:gap-6 lg:grid">
            {/* 1. WhatsApp nativo */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">WhatsApp nativo</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Conecte-se com seus clientes de forma simples e segura.
                </p>
              </div>
            </div>

            {/* 2. Automações e funis */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">Automações e funis</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Do primeiro contato ao fechamento, tudo no fluxo certo.
                </p>
              </div>
            </div>

            {/* 3. Agentes de IA */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">Agentes de IA</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Atendimento inteligente 24/7, sem perder a qualidade.
                </p>
              </div>
            </div>

            {/* 4. Campanhas e disparos */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">Campanhas e disparos</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Mais alcance, mais engajamento, mais conversões.
                </p>
              </div>
            </div>

            {/* 5. CRM integrado */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">CRM integrado</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Organize seus leads e vendas em um só lugar.
                </p>
              </div>
            </div>

            {/* 6. Multiatendimento */}
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF6A00]/10 text-[#FF6A00] border border-[#FF6A00]/15 shadow-xs">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">Multiatendimento</h4>
                <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                  Vários atendentes, vários canais, em um só painel.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Signature */}
        <div className="pt-6 sm:pt-8">
          <p className="font-serif italic text-lg sm:text-xl text-[#FF6A00] font-bold tracking-wide">
            Tecnologia que trabalha por você.
          </p>
        </div>
      </div>

      {/* RIGHT COLUMN: Floating Login Card */}
      <div className="relative z-10 flex items-center justify-center p-4 pb-8 sm:p-8 lg:col-span-5 lg:p-10">
        <div className="w-full max-w-md rounded-2xl border border-border/70 bg-card p-5 shadow-2xl transition-all sm:p-9">
          {/* Card Top Logo - Destacado e Conectado com a Identidade */}
          <div className="flex flex-col items-center justify-center mb-6">
            <div className="relative inline-flex items-center justify-center px-6 py-3.5 rounded-2xl bg-gradient-to-b from-[#FF7A00]/10 via-[#FF7A00]/5 to-transparent border border-[#FF7A00]/25 shadow-md shadow-[#FF7A00]/10 backdrop-blur-xs transition-all hover:border-[#FF7A00]/40 hover:shadow-lg hover:shadow-[#FF7A00]/15">
              {/* Ambient radial glow behind the badge */}
              <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-[#FF7A00]/20 via-[#FFA85C]/15 to-amber-500/10 blur-sm -z-10" />
              <WooChatLogo
                variant="horizontal"
                size="xl"
                showTagline={true}
                className="scale-110 sm:scale-115 py-0.5"
              />
            </div>
          </div>

          {/* Heading */}
          <div className="text-center mb-6">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              {inviteToken ? t("titleAccept") : "Bem-vindo de volta"}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {inviteToken ? t("descAccept") : "Entre na sua conta para continuar."}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            {linkErrorMessage && !error && (
              <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-500 dark:text-amber-300">
                {linkErrorMessage}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-red-500/20 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500 dark:text-red-400">
                {error}
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold text-foreground">
                E-mail
              </Label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="email"
                  type="email"
                  placeholder="voce@exemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="pl-10 h-10 border-border bg-muted/40 text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:ring-primary/20 rounded-lg text-sm"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-semibold text-foreground">
                  Senha
                </Label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-[#FF6A00] hover:underline"
                >
                  Esqueceu a senha?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="password"
                  type="password"
                  placeholder="Digite sua senha"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="pl-10 h-10 border-border bg-muted/40 text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:ring-primary/20 rounded-lg text-sm"
                />
              </div>
            </div>

            {/* Primary Submit Button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-[#FF6A00] hover:bg-[#E55F00] text-white font-semibold rounded-lg shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-2 text-sm mt-2"
            >
              {loading ? (
                <span>Entrando...</span>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>


          </form>

          <div className="mt-4">
            <PwaBootstrap />
          </div>

          {/* Footer Signup Link */}
          <div className="mt-6 text-center text-xs text-muted-foreground">
            Não tem uma conta?{" "}
            <Link
              href={
                inviteToken
                  ? `/signup?invite=${encodeURIComponent(inviteToken)}`
                  : "/signup"
              }
              className="font-bold text-[#FF6A00] hover:underline"
            >
              Criar conta
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
