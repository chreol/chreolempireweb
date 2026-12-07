import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canDownloadInvoice } from "@/lib/companyInfo";
import { buildInvoicePdf, resolvePaymentMethodName, resolveTransactionDetails, type InvoiceLine } from "@/lib/invoicePdf";

export const runtime = "nodejs";

interface OrderRow {
  id: string;
  created_at?: string;
  summary?: string;
  total?: number;
  payment_method?: string;
  status?: string;
  payment_status?: string;
  client_name?: string;
  client_email?: string;
  client_phone?: string;
  user_id?: string | null;
  details?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try { return asRecord(JSON.parse(value)); } catch { return {}; }
  }
  return typeof value === "object" ? value as Record<string, unknown> : {};
}

function linesFrom(details: Record<string, unknown>, summary: string, total: number): InvoiceLine[] {
  const raw = details.items;
  if (!Array.isArray(raw)) {
    return [{ name: summary || "Commande", qty: 1, price: total }];
  }
  const lines = raw.map((item) => {
    const row = asRecord(item);
    const qty = Number(row.qty ?? 1);
    const price = Number(row.price ?? 0);
    return {
      name: String(row.name ?? "Article"),
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      price: Number.isFinite(price) ? price : 0,
    };
  }).filter(line => line.name);
  return lines.length > 0 ? lines : [{ name: summary || "Commande", qty: 1, price: total }];
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ orderId: string }> }): Promise<Response> {
  let id = "";
  try {
    const { orderId } = await ctx.params;
    id = decodeURIComponent(orderId ?? "").trim();
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) {
      return Response.json({ error: "Référence invalide" }, { status: 400 });
    }

    // Authentification : 
    //  - Utilisateur connecté → doit être le propriétaire de la commande (order.user_id).
    //  - Utilisateur invité (session null) → autorisé via la possession de l'ID unique.
    const session = await auth();
    const sessionUserId = (session?.user as { id?: string } | null | undefined)?.id ?? null;

    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    if (!sbUrl || !key) return Response.json({ error: "Stockage non configuré" }, { status: 503 });

    const res = await fetch(
      `${sbUrl}/rest/v1/orders?id=eq.${encodeURIComponent(id)}&select=id,created_at,summary,total,payment_method,status,payment_status,client_name,client_email,client_phone,user_id,details&limit=1`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" },
    );
    if (!res.ok) return Response.json({ error: "Commande introuvable" }, { status: 502 });

    const rows = await res.json() as OrderRow[];
    const order = Array.isArray(rows) ? rows[0] : undefined;
    if (!order) return Response.json({ error: "Commande introuvable" }, { status: 404 });

    // Sécurité commande ↔ utilisateur : un compte connecté ne peut récupérer
    // que ses propres commandes. Les invités passent (possession via l'ID).
    const orderUserId = typeof order.user_id === "string" ? order.user_id : null;
    if (sessionUserId) {
      if (!orderUserId || orderUserId !== sessionUserId) {
        return Response.json({ error: "Accès refusé" }, { status: 403 });
      }
    }

    if (!canDownloadInvoice(order.status, order.payment_status)) {
      return Response.json({ error: "Facture disponible uniquement pour une commande livrée ou payée" }, { status: 403 });
    }

    const details = asRecord(order.details);
    const paymentDetails = asRecord(details.payment_details);
    const total = Number(order.total ?? 0);
    const commission = Number(details.commission ?? 0);
    const operatorFee = Number(details.operatorFee ?? 0);
    const clientPhone = order.client_phone ?? "";
    const pdf = await buildInvoicePdf({
      id: order.id,
      createdAt: order.created_at ?? "",
      clientName: order.client_name ?? "",
      clientEmail: order.client_email ?? "",
      clientPhone,
      paymentMethod: resolvePaymentMethodName(details, order.payment_method ?? ""),
      paymentDetails,
      orderDetails: details,
      transactionDetails: resolveTransactionDetails(details, clientPhone),
      status: order.status ?? "",
      paymentStatus: order.payment_status ?? null,
      lines: linesFrom(details, order.summary ?? "", total),
      commission: Number.isFinite(commission) ? commission : 0,
      commissionLabel: String(details.commissionLabel ?? "Frais"),
      operatorFee: Number.isFinite(operatorFee) ? operatorFee : 0,
      operatorFeeLabel: typeof details.operatorFeeLabel === "string" ? details.operatorFeeLabel : "",
      total,
    });

    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="facture-${id}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[invoices] generation PDF impossible", {
      orderId: id,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return Response.json({ error: "Génération de la facture impossible." }, { status: 500 });
  }
}
