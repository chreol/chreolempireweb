import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUCKET = "payment-proofs";
const RETENTION_DAYS = 30;

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice("Bearer ".length).trim();
  return safeEqual(token, secret);
}

function asDetails(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

function extractStoragePath(proofUrl: string): string | null {
  const trimmed = proofUrl.trim();
  if (!trimmed) return null;

  const marker = `/${BUCKET}/`;
  const idx = trimmed.indexOf(marker);
  if (idx !== -1) {
    const rawPath = trimmed.slice(idx + marker.length).split("?")[0];
    try {
      return decodeURIComponent(rawPath).replace(/^\/+/, "") || null;
    } catch {
      return rawPath.replace(/^\/+/, "") || null;
    }
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return trimmed.split("?")[0].replace(/^\/+/, "") || null;
  }

  return null;
}

async function handleCleanup(req: NextRequest): Promise<Response> {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!sbUrl || !sbKey) {
    console.error("[cron/cleanup-proofs] Configuration Supabase manquante");
    return NextResponse.json({ error: "Supabase non configuré" }, { status: 503 });
  }

  const supabase = createClient(sbUrl, sbKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cutoffDate = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: orders, error: queryError } = await supabase
    .from("orders")
    .select("id, created_at, proof_url, details")
    .lt("created_at", cutoffDate)
    .or("proof_url.not.is.null,details->>payment_proof_url.not.is.null");

  if (queryError) {
    console.error("[cron/cleanup-proofs] Erreur requête Supabase:", queryError);
    return NextResponse.json({ error: "Erreur lecture commandes Supabase" }, { status: 500 });
  }

  const rows = Array.isArray(orders) ? orders : [];
  let deletedCount = 0;
  let errorsCount = 0;

  for (const order of rows) {
    const details = asDetails(order.details);
    const proofUrl =
      (typeof order.proof_url === "string" && order.proof_url.trim()) ||
      (typeof details.payment_proof_url === "string" && details.payment_proof_url.trim()) ||
      "";

    if (!proofUrl) continue;

    const storagePath = extractStoragePath(proofUrl);
    if (!storagePath) {
      console.error("[cron/cleanup-proofs] Chemin Storage introuvable pour commande:", order.id, proofUrl);
      errorsCount++;
      continue;
    }

    try {
      const { error: removeError } = await supabase.storage
        .from(BUCKET)
        .remove([storagePath]);

      if (removeError) {
        console.error("[cron/cleanup-proofs] Erreur suppression Storage:", {
          orderId: order.id,
          storagePath,
          error: removeError.message,
        });
        errorsCount++;
        continue;
      }

      const nextDetails = { ...details, payment_proof_url: null };
      const { error: updateError } = await supabase
        .from("orders")
        .update({ proof_url: null, details: nextDetails })
        .eq("id", order.id);

      if (updateError) {
        console.error("[cron/cleanup-proofs] Erreur mise à jour commande:", {
          orderId: order.id,
          error: updateError.message,
        });
        errorsCount++;
        continue;
      }

      deletedCount++;
    } catch (err) {
      console.error("[cron/cleanup-proofs] Exception traitement commande:", order.id, err);
      errorsCount++;
    }
  }

  console.log("[cron/cleanup-proofs] Résumé nettoyage:", {
    cutoffDate,
    checked: rows.length,
    deletedCount,
    errorsCount,
  });

  return NextResponse.json({
    ok: true,
    cutoffDate,
    checked: rows.length,
    deleted: deletedCount,
    errors: errorsCount,
  });
}

export async function GET(req: NextRequest): Promise<Response> {
  return handleCleanup(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handleCleanup(req);
}
