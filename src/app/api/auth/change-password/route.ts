import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findAuthUserByEmail, updateAuthPassword } from "@/lib/authUsers";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const session = await auth();
    const sessionUser = session?.user as { email?: string | null } | undefined;
    const email = sessionUser?.email?.trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "Connexion requise." }, { status: 401 });

    const body = await req.json();
    const password = String(body?.password ?? "");
    if (password.length < 8) {
      return NextResponse.json({ error: "Le mot de passe doit contenir au moins 8 caractères." }, { status: 400 });
    }

    const user = await findAuthUserByEmail(email);
    if (!user) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
    const updated = await updateAuthPassword(user.id, password);
    if (!updated) return NextResponse.json({ error: "Impossible de modifier le mot de passe." }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[auth/password]", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
