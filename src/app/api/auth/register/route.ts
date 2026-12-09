import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { announceNewSignup } from "@/lib/authUsers";
import { sendWelcomeEmail } from "@/lib/emails/welcomeEmail";
import { normalizeOrderPhone } from "@/lib/cmPhone";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const rawPhone = String(body?.phone ?? "").trim();
    const phone = normalizeOrderPhone(rawPhone) ?? rawPhone;
    const password = String(body?.password ?? "");

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Champs requis invalides." }, { status: 400 });
    }
    if (!phone || phone.replace(/\D/g, "").length < 6) {
      return NextResponse.json({ error: "Numéro de téléphone / WhatsApp invalide." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Le mot de passe doit contenir au moins 8 caractères." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "https://placeholder.supabase.co";
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
    if (!supabaseServiceKey) {
      console.error("[auth/register] SUPABASE_SERVICE_ROLE_KEY manquante");
      return NextResponse.json({ error: "Service de création de compte temporairement indisponible. Veuillez réessayer dans quelques instants." }, { status: 503 });
    }

    const siteUrl = (
      process.env.VERCEL && !(process.env.NEXTAUTH_URL ?? "").startsWith("https://")
        ? "https://shop.chreolempire.com"
        : process.env.NEXTAUTH_URL || "https://shop.chreolempire.com"
    ).replace(/\/$/, "");
    const emailRedirectTo = `${siteUrl}/compte`;

    const supabase = createSupabaseAdminClient(
      supabaseUrl,
      supabaseServiceKey,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name, phone },
        emailRedirectTo,
      },
    });

    console.log("[auth/register] signUp résultat :", {
      email,
      emailRedirectTo,
      userId: data?.user?.id ?? null,
      emailConfirmedAt: data?.user?.email_confirmed_at ?? null,
      confirmationSentAt: data?.user?.confirmation_sent_at ?? null,
      identitiesCount: Array.isArray(data?.user?.identities) ? data.user.identities.length : null,
      hasSession: Boolean(data?.session),
      errorCode: error?.code ?? null,
      errorStatus: error?.status ?? null,
      errorMessage: error?.message ?? null,
    });

    if (error) {
      const errorMessage = error.message?.toLowerCase() ?? "";
      if (errorMessage.includes("rate limit") || error.status === 429) {
        console.error("[auth/register] SMTP / rate limit Supabase dépassé :", {
          code: error.code ?? null,
          status: error.status ?? null,
          message: error.message,
        });
        return NextResponse.json(
          { error: "Trop de tentatives ou quota d'envoi d'email dépassé. Veuillez réessayer dans quelques minutes." },
          { status: 429 },
        );
      }
      if (errorMessage.includes("already registered") || errorMessage.includes("already")) {
        return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
      }
      if (errorMessage.includes("invalid api key") || errorMessage.includes("api key") || errorMessage.includes("jwt")) {
        // Clé Supabase absente/invalide : message générique côté client (jamais de secret technique).
        return NextResponse.json({ error: "Service de création de compte temporairement indisponible. Veuillez réessayer dans quelques instants." }, { status: 503 });
      }
      console.error("[auth/register] échec création utilisateur :", {
        code: error.code ?? null,
        status: error.status ?? null,
        message: error.message,
      });
      return NextResponse.json({ error: error.message ?? "Création du compte impossible." }, { status: 500 });
    }

    // Supabase renvoie parfois un user factice avec identities: [] quand l'email existe déjà
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      console.warn("[auth/register] signUp silencieux : email déjà existant (identities vide)", { email });
      return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
    }

    const requiresConfirmation = Boolean(data?.user && !data.user.email_confirmed_at);
    if (requiresConfirmation && !data?.user?.confirmation_sent_at) {
      console.warn("[auth/register] confirmation_sent_at absent après signUp (vérifier SMTP / Brevo dans Supabase)", {
        email,
        userId: data?.user?.id ?? null,
      });
    }

    try {
      await sendWelcomeEmail(data.user?.email ?? email, name);
    } catch (err) {
      console.error("[auth/register] email de bienvenue :", err instanceof Error ? err.message : "unknown");
    }

    if (data.user?.id) {
      await announceNewSignup(data.user.id, name, data.user.email ?? email);
    }

    return NextResponse.json({
      ok: true,
      requiresConfirmation,
      user: { id: data?.user?.id ?? null, email: data?.user?.email ?? email },
    });
  } catch (e) {
    console.error("[auth/register] erreur :", e);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
