import { NextRequest } from "next/server";
import { getAdminSecret, verifyAdminToken } from "@/lib/adminAuth";
import { patchForWorkflow, type OrderWorkflow } from "@/lib/orderWorkflow";
import { readAmount } from "@/lib/orderMargin";

export const runtime = "edge";

async function authOk(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get("admin_token")?.value ?? "";
  const secret = getAdminSecret();
  return Boolean(secret && await verifyAdminToken(token, secret));
}

// Service key bypasse les RLS — obligatoire pour SELECT / PATCH admin
function sbHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.SUPABASE_SERVICE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || "";
  return {
    "Content-Type": "application/json",
    apikey: key,
    Authorization: `Bearer ${key}`,
  };
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  console.log("Service Key loaded:", !!process.env.SUPABASE_SERVICE_ROLE_KEY);

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return Response.json({ error: "Supabase non configuré" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const requested = parseInt(searchParams.get("limit") ?? "100", 10);
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 1000) : 100;

  let endpoint = `${url}/rest/v1/orders?select=*&order=created_at.desc&limit=${limit}`;
  if (status && status !== "all") endpoint += `&status=eq.${encodeURIComponent(status)}`;

  try {
    const res = await fetch(endpoint, { headers: sbHeaders(), cache: "no-store" });
    const rawBody = await res.text();

    if (!res.ok) {
      console.log("[admin/orders GET] Réponse brute Supabase (erreur):", {
        status: res.status,
        rawBody,
      });
      let parsedDetail: unknown = rawBody;
      try { parsedDetail = JSON.parse(rawBody); } catch { /* raw text */ }
      return Response.json({ error: "Erreur Supabase — vérifiez SUPABASE_SERVICE_ROLE_KEY", detail: parsedDetail }, { status: 502 });
    }

    const data = JSON.parse(rawBody);
    console.log("[admin/orders GET]", {
      status: status ?? "all",
      limit,
      httpStatus: res.status,
      count: Array.isArray(data) ? data.length : null,
    });

    return Response.json(data);
  } catch (err) {
    console.error("[admin/orders GET] Exception:", err);
    return Response.json({ error: "Erreur réseau Supabase" }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  if (!(await authOk(req))) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return Response.json({ error: "Supabase non configuré" }, { status: 503 });

  const body = await req.json();
  const { id, ids, status, workflow, internalNote, cost, cancelReason } = body as {
    id?: string;
    ids?: string[];
    status?: string;
    workflow?: string;
    internalNote?: string;
    cost?: number | string;
    cancelReason?: string;
  };
  const targets = (Array.isArray(ids) ? ids : [])
    .concat(id ? [id] : [])
    .map(value => value.trim())
    .filter((value, index, list) => /^[A-Za-z0-9_-]{8,80}$/.test(value) && list.indexOf(value) === index);
  if (targets.length === 0) return Response.json({ error: "id requis" }, { status: 400 });
  if (targets.length > 100) return Response.json({ error: "100 commandes maximum" }, { status: 400 });
  if (targets.length > 1 && typeof internalNote === "string") {
    return Response.json({ error: "La note se modifie commande par commande." }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  const allowedStatus = new Set(["pending", "processing", "done", "cancelled"]);
  if (workflow) {
    const known = ["PENDING", "PROCESSING", "PAID", "DELIVERED", "CANCELLED"];
    if (!known.includes(workflow)) return Response.json({ error: "Statut inconnu" }, { status: 400 });
    Object.assign(patch, patchForWorkflow(workflow as OrderWorkflow));
  } else if (status) {
    if (!allowedStatus.has(status)) return Response.json({ error: "Statut inconnu" }, { status: 400 });
    patch.status = status;
  }

  if (cost !== undefined && cost !== null && String(cost).trim() !== "") {
    if (targets.length !== 1) return Response.json({ error: "Le coût se modifie commande par commande." }, { status: 400 });
    const realCost = readAmount(cost);
    if (realCost === null || realCost < 0) return Response.json({ error: "Coût invalide." }, { status: 400 });
    const current = await fetch(
      `${url}/rest/v1/orders?id=eq.${encodeURIComponent(targets[0])}&select=total,details&limit=1`,
      { headers: sbHeaders(), cache: "no-store" },
    );
    if (!current.ok) return Response.json({ error: "Commande introuvable" }, { status: 502 });
    const rows = await current.json();
    if (!Array.isArray(rows) || !rows[0]) return Response.json({ error: "Commande introuvable" }, { status: 404 });
    const total = Number(rows[0].total) || 0;
    const profit = Math.round((total - realCost) * 100) / 100;
    let details: Record<string, unknown> = {};
    const raw = rows[0]?.details;
    if (typeof raw === "string") {
      try { details = JSON.parse(raw) as Record<string, unknown>; } catch { details = {}; }
    } else if (raw && typeof raw === "object") details = raw as Record<string, unknown>;
    patch.cost = realCost;
    patch.profit = profit;
    patch.details = { ...details, cost: realCost, profit };
  }

  if (typeof internalNote === "string") {
    const current = await fetch(
      `${url}/rest/v1/orders?id=eq.${encodeURIComponent(targets[0])}&select=details&limit=1`,
      { headers: sbHeaders(), cache: "no-store" },
    );
    if (!current.ok) return Response.json({ error: "Note non enregistrée" }, { status: 502 });
    const rows = await current.json();
    if (!Array.isArray(rows) || !rows[0]) return Response.json({ error: "Commande introuvable" }, { status: 404 });
    let details: Record<string, unknown> = {};
    const raw = Array.isArray(rows) ? rows[0]?.details : undefined;
    if (typeof raw === "string") {
      try { details = JSON.parse(raw) as Record<string, unknown>; } catch { details = {}; }
    } else if (raw && typeof raw === "object") {
      details = raw as Record<string, unknown>;
    }
    patch.details = { ...details, internalNote: internalNote.slice(0, 2000) };
  }

  if (typeof cancelReason === "string" && cancelReason.trim()) {
    if (targets.length !== 1) return Response.json({ error: "Le motif se modifie commande par commande." }, { status: 400 });
    const reason = cancelReason.trim().slice(0, 300);
    patch.cancel_reason = reason;
    if (!patch.details) {
      const current = await fetch(
        `${url}/rest/v1/orders?id=eq.${encodeURIComponent(targets[0])}&select=details&limit=1`,
        { headers: sbHeaders(), cache: "no-store" },
      );
      if (current.ok) {
        const rows = await current.json();
        let details: Record<string, unknown> = {};
        const raw = Array.isArray(rows) ? rows[0]?.details : undefined;
        if (typeof raw === "string") {
          try { details = JSON.parse(raw) as Record<string, unknown>; } catch { details = {}; }
        } else if (raw && typeof raw === "object") {
          details = raw as Record<string, unknown>;
        }
        patch.details = { ...details, cancelReason: reason };
      }
    } else {
      patch.details = { ...(patch.details as Record<string, unknown>), cancelReason: reason };
    }
  }

  if (Object.keys(patch).length === 0) {
    return Response.json({ error: "Aucune modification" }, { status: 400 });
  }

  const filter = targets.length === 1
    ? `id=eq.${encodeURIComponent(targets[0])}`
    : `id=in.(${targets.map(value => encodeURIComponent(value)).join(",")})`;
  const res = await fetch(`${url}/rest/v1/orders?${filter}`, {
    method: "PATCH",
    headers: { ...sbHeaders(), Prefer: "return=minimal" },
    body: JSON.stringify(patch),
  });

  if (!res.ok) {
    console.error("[admin/orders PATCH] Supabase error:", res.status, await res.text().catch(() => ""));
    return Response.json({ error: "Mise à jour impossible" }, { status: 502 });
  }
  return Response.json({ ok: true, updated: targets.length, profit: patch.profit ?? null });
}
