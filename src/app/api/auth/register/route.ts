import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { announceNewSignup } from "@/lib/authUsers";
import { sendWelcomeEmail } from "@/lib/emails/welcomeEmail";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");

    if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Champs requis invalides." }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "Le mot de passe doit contenir au moins 8 caractères." }, { status: 400 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder.supabase.co";
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
    if (!supabaseServiceKey) {
      console.error("[auth/register] SUPABASE_SERVICE_ROLE_KEY manquante");
      return NextResponse.json({ error: "Service de création de compte temporairement indisponible. Veuillez réessayer dans quelques instants." }, { status: 503 });
    }

    const supabase = createSupabaseAdminClient(
      supabaseUrl,
      supabaseServiceKey,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    let { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name } },
    });

    if (error?.message?.toLowerCase().includes("rate limit")) {
      console.error("[auth/register] signUp limité, repli sans email de confirmation");
      const created = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: name },
      });
      data = { user: created.data.user, session: null };
      error = created.error;
    }

    if (error) {
      const errorMessage = error.message?.toLowerCase() ?? "";
      if (errorMessage.includes("already registered") || errorMessage.includes("already")) {
        return NextResponse.json({ error: "Cet email est déjà utilisé." }, { status: 409 });
      }
      if (errorMessage.includes("invalid api key") || errorMessage.includes("api key") || errorMessage.includes("jwt")) {
        // Clé Supabase absente/invalide : message générique côté client (jamais de secret technique).
        return NextResponse.json({ error: "Service de création de compte temporairement indisponible. Veuillez réessayer dans quelques instants." }, { status: 503 });
      }
      console.error("[auth/register] échec création utilisateur :", error.message);
      return NextResponse.json({ error: error.message ?? "Création du compte impossible." }, { status: 500 });
    }

    if (data.user?.id && !data.user.email_confirmed_at) {
      const confirmed = await supabase.auth.admin.updateUserById(data.user.id, { email_confirm: true });
      if (confirmed.error) {
        console.error("[auth/register] confirmation :", confirmed.error.message);
      }
    }

    try {
      await sendWelcomeEmail(data.user?.email ?? email, name);
    } catch (error) {
      console.error("[auth/register] email de bienvenue :", error instanceof Error ? error.message : "unknown");
    }

    if (data.user?.id) {
      await announceNewSignup(data.user.id, name, data.user.email ?? email);
    }

    return NextResponse.json({ ok: true, user: { id: data?.user?.id ?? null, email: data?.user?.email ?? email } });
  } catch (e) {
    console.error("[auth/register] erreur :", e);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
