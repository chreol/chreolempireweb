"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import { X, RefreshCw, MessageCircle } from "lucide-react";
import { canDownloadInvoice } from "@/lib/companyInfo";
import { CONTACT, paymentProcedureText } from "@/lib/services";

export type ClientOrderStatusValue = "pending" | "completed" | "cancelled";

export type ClientOrderView = {
  id: string;
  orderId: string;
  date: string;
  service: string;
  details: string;
  amount: number;
  status: ClientOrderStatusValue;
  invoice: boolean;
  cancelReason: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
};

const STATUS_BADGE: Record<ClientOrderStatusValue, { label: string; emoji: string; bg: string; border: string; color: string }> = {
  pending: { label: "En attente", emoji: "🟠", bg: "#1A1500", border: "#C9A84C44", color: "#C9A84C" },
  completed: { label: "Livrée", emoji: "🟢", bg: "#0D1A0F", border: "#25D36644", color: "#25D366" },
  cancelled: { label: "Annulée", emoji: "🔴", bg: "#1A0A0A", border: "#EF444444", color: "#EF4444" },
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try { return asRecord(JSON.parse(value)); } catch { return {}; }
  }
  return typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function toClientOrder(row: Record<string, unknown>): ClientOrderView {
  const details = (row.details ?? {}) as { service?: string; sourceUrl?: string; cancelReason?: string } | null;
  const raw = String(row.status ?? "pending");
  const mapped: ClientOrderStatusValue = ["completed", "done", "delivered", "livree", "livrée"].includes(raw)
    ? "completed"
    : raw === "cancelled" || raw === "canceled"
      ? "cancelled"
      : "pending";
  const fullId = String(row.id ?? "");
  return {
    id: fullId.slice(-8).toUpperCase(),
    orderId: fullId,
    date: String(row.created_at ?? ""),
    service: String(details?.service ?? row.summary ?? "Commande"),
    details: String(details?.sourceUrl ?? details?.service ?? row.summary ?? ""),
    amount: Number(row.total ?? 0),
    status: mapped,
    invoice: canDownloadInvoice(String(row.status ?? ""), String(row.payment_status ?? "")),
    cancelReason: String(details?.cancelReason ?? ""),
    clientName: String(row.client_name ?? "") || undefined,
    clientEmail: String(row.client_email ?? "") || undefined,
    clientPhone: String(row.client_phone ?? "") || undefined,
  };
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export type OrderDetailRow = { label: string; value: string };

const ORDER_DETAIL_LABELS: Record<string, string> = {
  coupon_type: "Type de coupon",
  coupon_value_eur: "Valeur du coupon (EUR)",
  coupon_code: "Code du coupon",
  payout_operator: "Opérateur de versement",
  payout_phone: "Téléphone de versement",
  crypto_network: "Réseau crypto",
  wallet_address: "Adresse wallet crypto",
  crypto_qty: "Quantité crypto",
  paypal_email: "Email PayPal",
  flow: "Type de transaction",
  collectionOperator: "Opérateur de collection",
  serviceTotal: "Montant du service",
  depositAmount: "Montant à déposer",
  commission: "Commission",
  operatorFee: "Frais opérateur",
};

const ORDER_DETAIL_EXCLUDED = new Set(["cost", "profit", "payout", "internal_note", "internalNote"]);

/** Itère sur les clés du bloc `details` et traduit les clés techniques en libellés lisibles. */
export function renderOrderDetails(details: Record<string, unknown> | null | undefined): OrderDetailRow[] {
  if (!details) return [];
  const rows: OrderDetailRow[] = [];
  for (const [key, rawValue] of Object.entries(details)) {
    if (ORDER_DETAIL_EXCLUDED.has(key)) continue;
    const label = ORDER_DETAIL_LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
    if (rawValue === null || rawValue === undefined) continue;
    const value = typeof rawValue === "object" ? JSON.stringify(rawValue) : String(rawValue);
    const trimmed = value.trim();
    if (trimmed === "") continue;
    rows.push({ label, value: trimmed });
  }
  return rows;
}

/** Construit les lignes « propres » des détails de transaction (frais, opérateur, wallet, items…). */
function buildTransactionRows(details: Record<string, unknown>): { label: string; value: string }[] {
  const items = Array.isArray(details.items) ? (details.items as unknown[]) : [];
  const lines: { label: string; value: string }[] = [];
  if (items.length > 0) {
    for (const item of items) {
      const it = (item && typeof item === "object") ? (item as Record<string, unknown>) : {};
      const name = String(it.name ?? "Article");
      const qty = String(it.qty ?? 1);
      const price = Number(it.price ?? it.amount ?? 0);
      lines.push({ label: `${name} — Qté ${qty}`, value: `${price.toLocaleString("fr-FR")} FCFA` });
    }
    return lines;
  }
  const push = (label: string, value: unknown) => {
    if (value === null || value === undefined) return;
    const str = typeof value === "object" ? JSON.stringify(value) : String(value);
    const trimmed = str.trim();
    if (trimmed === "") return;
    lines.push({ label, value: trimmed });
  };
  push("Service", details.service);
  push("Type de transaction", details.flow);
  push("Opérateur de collection", details.collectionOperator);
  push("Frais opérateur", details.operatorFee);
  push("Libellé frais opérateur", details.operatorFeeLabel);
  push("Commission", details.commission);
  push("Libellé commission", details.commissionLabel);
  push("Montant du service", details.serviceTotal);
  push("Montant à déposer", details.depositAmount);
  push("Versement client", details.payout);
  push("Wallet crypto", details.cryptoWallet);
  push("Réseau crypto", details.cryptoNetwork);
  push("Compte PayPal client", details.paypalId);
  push("Email PayPal", details.paypalEmail);
  push("Cible de versement", details.payoutTarget);
  const pd = details.payment_details;
  if (pd && typeof pd === "object") {
    const d = pd as Record<string, unknown>;
    const proc = paymentProcedureText(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v ?? "")])));
    for (const [key, value] of Object.entries(d)) {
      push(key === "instructions" ? "Instructions" : key, value);
    }
    if (proc) push("Procédure de paiement", proc);
  }
  return lines;
}

export default function ClientOrderDetailsModal({ order, onClose }: { order: ClientOrderView; onClose: () => void }) {
  const { data: session } = useSession();
  const [card, setCard] = useState<ClientOrderView>(order);
  const [rawDetails, setRawDetails] = useState<Record<string, unknown> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchFresh = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const sessionUser = session?.user as { id?: string; email?: string | null } | null | undefined;
      const sessionUserId = sessionUser?.id?.trim() ?? "";
      const sessionEmail = sessionUser?.email?.toLowerCase().trim() ?? "";
      const params = new URLSearchParams();
      if (sessionEmail) params.set("email", sessionEmail);
      if (sessionUserId) params.set("userId", sessionUserId);
      const qs = params.toString();
      const res = await fetch(`/api/orders${qs ? `?${qs}` : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error("refresh_failed");
      const rows: unknown[] = await res.json();
      const found = (Array.isArray(rows) ? rows : []).find(
        (row) => String(((row ?? {}) as Record<string, unknown>).id ?? "").toLowerCase() === order.orderId.toLowerCase(),
      ) as Record<string, unknown> | undefined;
      if (!found) throw new Error("not_found");
      const next = toClientOrder(found);
      setCard(next);
      const d = (found.details ?? null) as Record<string, unknown> | null;
      setRawDetails(d && typeof d === "object" ? d : null);
    } catch {
      setError("Impossible de rafraîchir le statut. Veuillez réessayer.");
    } finally {
      setRefreshing(false);
    }
  }, [order.orderId, order, session]);

  useEffect(() => {
    void fetchFresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderId]);

  const details = rawDetails && Object.keys(rawDetails).length > 0 ? rawDetails : asRecord(card.details);
  const badge = STATUS_BADGE[card.status];
  const txRows = renderOrderDetails(details);
  const waUrl = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
    `Bonjour Chreol Empire, je suis le client et je souhaite le suivi de ma commande de référence ${card.id} (statut : ${badge.label}). Merci.`,
  )}`;

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ background: "rgba(0,0,0,0.8)" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--gold)]/30 bg-[#0D0D0D] p-5 shadow-2xl sm:rounded-2xl sm:p-6"
        style={{ background: "#0D0D0D", border: "1px solid rgba(197,154,74,0.3)" }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--gold)" }}>Historique commande</p>
            <h3 className="mt-1 text-xl font-black text-white">Commande #{card.id}</h3>
            <p className="mt-1 text-xs font-semibold text-white/55">Date : {card.date ? formatDate(card.date) : "—"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/10 text-white/70 transition-colors hover:border-[var(--gold)]/50 hover:text-[var(--gold)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-full px-3 py-1 text-[10px] font-black" style={{ background: badge.bg, border: `1px solid ${badge.border}`, color: badge.color }}>
            {badge.emoji} {badge.label}
          </span>
        </div>

        <dl className="mt-5 flex flex-col gap-2 rounded-2xl border border-white/10 bg-[#111111] p-4">
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Référence</dt>
            <dd className="text-right font-bold text-white break-all">{card.id}</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Service</dt>
            <dd className="text-right font-bold text-white">{card.service}</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Date</dt>
            <dd className="text-right font-bold text-white">{card.date ? formatDate(card.date) : "—"}</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Montant total</dt>
            <dd className="text-right font-black tabular-nums" style={{ color: "var(--gold)" }}>{card.amount.toLocaleString("fr-FR")} FCFA</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Nom</dt>
            <dd className="text-right font-bold text-white">{card.clientName || "—"}</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Email</dt>
            <dd className="text-right font-bold text-white break-all">{card.clientEmail || "—"}</dd>
          </div>
          <div className="flex justify-between gap-3 text-sm">
            <dt style={{ color: "var(--text-muted)" }}>Téléphone</dt>
            <dd className="text-right font-bold text-white">{card.clientPhone || "—"}</dd>
          </div>
        </dl>

        {card.status === "cancelled" && (
          <p className="mt-3 rounded-xl border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs font-bold text-red-300">
            Commande annulée — Motif : {card.cancelReason || "—"}
          </p>
        )}

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#111111] p-4">
          <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Détails de la transaction</p>
          {txRows.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-2">
              {txRows.map((row, i) => (
                <li key={`${row.label}-${i}`} className="flex items-start justify-between gap-3 text-sm">
                  <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
                  <span className="text-right font-bold text-white break-words" style={{ fontVariantNumeric: "tabular-nums" }}>{row.value}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-white/60">Aucun détail transaction disponible.</p>
          )}
        </section>

        {error && <p className="mt-3 text-xs" style={{ color: "#EF4444" }}>{error}</p>}

        <div className="mt-5 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => void fetchFresh()}
            disabled={refreshing}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--gold)] px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Actualisation…" : "Actualiser le statut"}
          </button>
          {card.status === "pending" && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#25D366]/50 px-5 text-sm font-black text-[#25D366] transition-colors hover:bg-[#25D366]/10"
            >
              <MessageCircle size={16} />
              Contacter le support sur WhatsApp
            </a>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
