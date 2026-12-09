import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { findAuthUserByEmail, getAuthUserById, updateAuthUserProfile } from "@/lib/authUsers";
import { normalizeOrderPhone } from "@/lib/cmPhone";

export const runtime = "nodejs";

async function resolveCurrentUser() {
  const session = await auth();
  const user = session?.user as { id?: string; email?: string | null; name?: string | null; phone?: string | null } | undefined;
  const email = user?.email?.trim().toLowerCase() ?? "";
  let userId = user?.id?.trim() ?? "";
  if (!email && !userId) return null;

  let record = userId ? await getAuthUserById(userId) : null;
  if (!record && email) {
    record = await findAuthUserByEmail(email);
    if (record) userId = record.id;
  }
  return {
    userId,
    email: record?.email ?? email,
    name: record?.name ?? (user?.name?.trim() || email.split("@")[0] || "Client"),
    phone: record?.phone ?? (typeof user?.phone === "string" ? user.phone.trim() : ""),
  };
}

export async function GET() {
  try {
    const current = await resolveCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }
    return NextResponse.json({
      id: current.userId,
      email: current.email,
      name: current.name,
      phone: current.phone,
    });
  } catch (err) {
    console.error("[api/account/profile] GET error :", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Impossible de charger le profil." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const current = await resolveCurrentUser();
    if (!current || !current.userId) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = await req.json().catch(() => ({})) as { phone?: unknown; name?: unknown };
    const patch: { phone?: string; name?: string } = {};

    if (typeof body.phone === "string") {
      const rawPhone = body.phone.trim();
      const digits = rawPhone.replace(/\D/g, "");
      if (digits.length < 7) {
        return NextResponse.json({ error: "Numéro de téléphone invalide." }, { status: 400 });
      }
      patch.phone = normalizeOrderPhone(rawPhone) ?? rawPhone;
    }

    if (typeof body.name === "string" && body.name.trim()) {
      patch.name = body.name.trim();
    }

    if (patch.phone === undefined && patch.name === undefined) {
      return NextResponse.json({ error: "Aucune modification fournie." }, { status: 400 });
    }

    const updated = await updateAuthUserProfile(current.userId, patch);
    if (!updated) {
      return NextResponse.json({ error: "Mise à jour du profil impossible." }, { status: 500 });
    }

    return NextResponse.json({
      id: current.userId,
      email: current.email,
      name: updated.name,
      phone: updated.phone,
    });
  } catch (err) {
    console.error("[api/account/profile] PATCH error :", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Impossible de mettre à jour le profil." }, { status: 500 });
  }
}
