import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Email invalide." }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      return NextResponse.json({ error: "Service indisponible." }, { status: 503 });
    }

    const siteUrl = (
      process.env.VERCEL && !(process.env.NEXTAUTH_URL ?? "").startsWith("https://")
        ? "https://shop.chreolempire.com"
        : process.env.NEXTAUTH_URL || "https://shop.chreolempire.com"
    ).replace(/\/$/, "");
    const redirectTo = `${siteUrl}/reset-password`;
    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      console.error("[auth/forgot-password] erreur Supabase :", {
        email,
        redirectTo,
        code: error.code ?? null,
        status: error.status ?? null,
        message: error.message,
      });
      return NextResponse.json({ error: "Impossible d'envoyer l'email de réinitialisation." }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[auth/forgot-password]", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
