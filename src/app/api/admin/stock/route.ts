import { NextRequest } from "next/server";
import { getAdminSecret, verifyAdminToken } from "@/lib/adminAuth";
import { contaboConfigured, deleteGiftCode, insertGiftCodes, listGiftCodes } from "@/lib/contabo";

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Connexion Contabo impossible";
  return message.replace(/mysql:\/\/\S+/gi, "mysql://…").slice(0, 180);
}

async function authOk(req: NextRequest) {
  const secret = getAdminSecret();
  return Boolean(secret && await verifyAdminToken(req.cookies.get("admin_token")?.value ?? "", secret));
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });
  if (!contaboConfigured()) return Response.json({ configured: false, codes: [] });
  try {
    const search = req.nextUrl.searchParams.get("q") ?? "";
    const codes = await listGiftCodes(search);
    return Response.json({ configured: true, codes });
  } catch (error) {
    return Response.json({ configured: true, codes: [], error: safeError(error) }, { status: 502 });
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });
  if (!contaboConfigured()) return Response.json({ error: "CONTABO_DATABASE_URL manquant" }, { status: 503 });
  try {
    const body = await req.json();
    const codes = String(body.codes ?? "").split(/\r?\n/);
    const inserted = await insertGiftCodes(String(body.product ?? ""), String(body.label ?? ""), codes);
    if (inserted === 0) return Response.json({ error: "Produit, libellé et au moins un code sont requis" }, { status: 400 });
    return Response.json({ ok: true, inserted });
  } catch (error) {
    return Response.json({ error: safeError(error) }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });
  if (!contaboConfigured()) return Response.json({ error: "CONTABO_DATABASE_URL manquant" }, { status: 503 });
  try {
    const body = await req.json();
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Identifiant invalide" }, { status: 400 });
    const deleted = await deleteGiftCode(id, String(body.source ?? "gift"), String(body.table ?? ""));
    return Response.json({ ok: true, deleted });
  } catch (error) {
    return Response.json({ error: safeError(error) }, { status: 502 });
  }
}
