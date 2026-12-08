import { NextRequest } from "next/server";
import { getAdminSecret, verifyAdminToken } from "@/lib/adminAuth";
import { chreolApiBase } from "@/lib/catalog";

export const runtime = "edge";

async function authOk(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get("admin_token")?.value ?? "";
  const secret = getAdminSecret();
  return Boolean(secret && (await verifyAdminToken(token, secret)));
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  try {
    const res = await fetch(`${chreolApiBase()}/api/admin/catalog`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return Response.json(
        { error: typeof data?.error === "string" ? data.error : "Erreur API Contabo", items: [] },
        { status: 502 },
      );
    }
    return Response.json({ items: Array.isArray(data?.items) ? data.items : [] });
  } catch {
    return Response.json({ error: "Connexion à l'API Contabo impossible", items: [] }, { status: 502 });
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const service_slug = String(body.service_slug ?? body.service ?? "").trim().toLowerCase();
  const label = String(body.label ?? "").trim();
  const price = Math.round(Number(body.price));
  const is_active = typeof body.is_active === "boolean" ? body.is_active : true;

  if (!service_slug) return Response.json({ error: "Service requis" }, { status: 400 });
  if (!label) return Response.json({ error: "Nom de l'offre requis" }, { status: 400 });
  if (!Number.isFinite(price) || price < 0) return Response.json({ error: "Prix invalide" }, { status: 400 });

  try {
    const res = await fetch(`${chreolApiBase()}/api/admin/catalog`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service_slug, label, price, is_active }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return Response.json(
        { error: typeof data?.error === "string" ? data.error : "Insertion impossible sur Contabo" },
        { status: 502 },
      );
    }
    return Response.json({ item: data?.item ?? null }, { status: 201 });
  } catch {
    return Response.json({ error: "Connexion à l'API Contabo impossible" }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "id invalide" }, { status: 400 });
  const wantActive = Boolean(body.is_active);

  try {
    const res = await fetch(`${chreolApiBase()}/api/admin/catalog/${id}`, {
      method: wantActive ? "PATCH" : "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return Response.json(
        { error: typeof data?.error === "string" ? data.error : "Mise à jour impossible sur Contabo" },
        { status: 502 },
      );
    }
    return Response.json({ ok: true, id, is_active: wantActive });
  } catch {
    return Response.json({ error: "Connexion à l'API Contabo impossible" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "id invalide" }, { status: 400 });

  try {
    const res = await fetch(`${chreolApiBase()}/api/admin/catalog/${id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return Response.json(
        { error: typeof data?.error === "string" ? data.error : "Désactivation impossible sur Contabo" },
        { status: 502 },
      );
    }
    return Response.json({ deactivated: true, id });
  } catch {
    return Response.json({ error: "Connexion à l'API Contabo impossible" }, { status: 502 });
  }
}
