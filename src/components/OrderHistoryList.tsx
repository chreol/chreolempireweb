"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useHistory } from "@/contexts/HistoryContext";
import { loadClientInfo } from "@/lib/clientInfo";
import { canDownloadInvoice } from "@/lib/companyInfo";
import { presentTransaction } from "@/lib/transactionPresenter";
import ClientOrderDetailsModal, { type ClientOrderView } from "@/components/ClientOrderDetailsModal";

type OrderCard = ClientOrderView & {
  waText?: string;
  currency?: string;
  isLocalOnly?: boolean;
};

const STATUS_STYLES = {
  pending: { label: "En attente", bg: "#1A1500", border: "#C9A84C44", color: "#C9A84C" },
  completed: { label: "Livrée", bg: "#0D1A0F", border: "#25D36644", color: "#25D366" },
  cancelled: { label: "Annulée", bg: "#1A0A0A", border: "#EF444444", color: "#EF4444" },
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export function useClientOrders() {
  const { data: session, status } = useSession();
  const { entries: localEntries } = useHistory();
  const [orders, setOrders] = useState<OrderCard[]>([]);
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const sessionUser = session?.user as { id?: string; email?: string | null } | null | undefined;
  const sessionUserId = sessionUser?.id?.trim() ?? "";
  const sessionEmail = sessionUser?.email?.toLowerCase().trim() ?? "";
  const email = sessionEmail || loadClientInfo()?.email?.toLowerCase().trim() || "";
  const requestKey = `${sessionUserId}|${email}`;

  useEffect(() => {
    if (status === "loading") return;
    if (!sessionUserId && !sessionEmail) return;
    if (!sessionUserId && !email) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (email) params.set("email", email);
    if (sessionUserId) params.set("userId", sessionUserId);
    fetch(`/api/orders?${params.toString()}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: unknown[]) => {
        if (cancelled) return;
        const list = (Array.isArray(rows) ? rows : []) as Array<Record<string, unknown>>;
        setOrders(list.map((row) => {
          const details = (row.details ?? {}) as { service?: string; sourceUrl?: string; cancelReason?: string } | null;
          const raw = String(row.status ?? "pending").toLowerCase();
          const mapped = ["completed", "done", "delivered", "livree", "livrée"].includes(raw)
            ? "completed"
            : raw === "cancelled" || raw === "canceled"
              ? "cancelled"
              : "pending";
          const fullId = String(row.id ?? "");
          const presented = presentTransaction(
            {
              id: fullId,
              summary: typeof row.summary === "string" ? row.summary : undefined,
              total: typeof row.total === "number" || typeof row.total === "string" ? row.total : undefined,
              payment_method: typeof row.payment_method === "string" ? row.payment_method : undefined,
              client_name: typeof row.client_name === "string" ? row.client_name : undefined,
              client_email: typeof row.client_email === "string" ? row.client_email : undefined,
              client_phone: typeof row.client_phone === "string" ? row.client_phone : undefined,
              details: row.details,
            },
            "client",
          );
          return {
            id: fullId.slice(-8).toUpperCase(),
            orderId: fullId,
            date: String(row.created_at ?? ""),
            service: presented.serviceTitle || String(row.summary ?? details?.service ?? "Commande"),
            details: String(row.summary ?? details?.service ?? ""),
            amount: Number(row.total ?? 0),
            status: mapped as OrderCard["status"],
            invoice: canDownloadInvoice(String(row.status ?? ""), String(row.payment_status ?? "")),
            cancelReason: String(details?.cancelReason ?? ""),
            clientName: String(row.client_name ?? "") || undefined,
            clientEmail: String(row.client_email ?? "") || undefined,
            clientPhone: String(row.client_phone ?? "") || undefined,
          };
        }));
      })
      .catch(() => { if (!cancelled) setOrders([]); })
      .finally(() => { if (!cancelled) setFetchedKey(requestKey); });
    return () => { cancelled = true; };
  }, [email, requestKey, sessionEmail, sessionUserId, status]);

  const authenticated = status === "authenticated";
  const loading = status === "loading" || (authenticated && Boolean(sessionUserId || sessionEmail) && fetchedKey !== requestKey);
  const localMapped: OrderCard[] = localEntries.map((entry) => ({
    id: entry.id,
    orderId: entry.orderId ?? "",
    date: entry.date,
    service: entry.service,
    details: entry.details,
    amount: entry.amount,
    status: entry.status,
    invoice: Boolean(entry.invoice),
    cancelReason: entry.cancelReason ?? "",
    waText: entry.waText,
    currency: entry.currency,
    isLocalOnly: !entry.orderId,
  }));

  const visibleOrders = authenticated
    ? (orders.length > 0 ? orders : localMapped)
    : localMapped;

  return { orders: visibleOrders, loading, authenticated };
}

export default function OrderHistoryList({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLanguage();
  const { orders, loading, authenticated } = useClientOrders();
  const [selectedOrder, setSelectedOrder] = useState<ClientOrderView | null>(null);

  if (loading) {
    return <p className="text-sm text-white/60">Chargement des commandes…</p>;
  }

  if (orders.length === 0) {
    return (
      <div className={embedded ? "py-6 text-center" : "py-10 text-center"}>
        <p className="mb-2 text-2xl font-black text-white">{t("history.none")}</p>
        <p className="mb-4 text-sm text-white/60">{authenticated ? t("history.none.desc") : "Connectez-vous pour voir vos commandes."}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {!authenticated && (
            <Link href="/signin" className="inline-flex min-h-11 items-center rounded-full border border-[var(--gold)]/50 px-5 text-sm font-black text-[var(--gold)]">
              Se connecter
            </Link>
          )}
          <Link href="/services" className="inline-flex min-h-11 items-center rounded-full bg-[var(--gold)] px-5 text-sm font-black text-black">
            {t("btn.see_all")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
    {!authenticated && (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gold)]/30 bg-[#1A1500] px-4 py-3 text-xs">
        <span style={{ color: "var(--gold)" }}>
          Commandes enregistrées sur cet appareil. Connectez-vous pour synchroniser tout votre historique.
        </span>
        <Link href="/signin" className="font-black text-white underline">
          Se connecter
        </Link>
      </div>
    )}
    <div className="flex flex-col gap-3">
      {orders.map((entry) => {
        const style = STATUS_STYLES[entry.status];
        return (
          <article
            key={entry.orderId || entry.id}
            onClick={() => setSelectedOrder(entry)}
            className="cursor-pointer rounded-2xl border border-white/10 bg-[#111111] p-4 sm:p-5 transition-colors hover:border-white/20"
          >
            {entry.status === "cancelled" && (
              <p className="mb-3 rounded-xl border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs font-bold text-red-300">
                Commande annulée — Motif : {entry.cancelReason || "—"}
              </p>
            )}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-white">{entry.service}</p>
                <p className="mt-0.5 truncate text-xs text-white/55">{entry.details}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <ChevronRight size={16} className="text-white/40" aria-hidden="true" />
                <span className="rounded-full px-2 py-0.5 text-[10px] font-black" style={{ background: style.bg, border: `1px solid ${style.border}`, color: style.color }}>
                  {style.label}
                </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-lg font-black tabular-nums text-[var(--gold)]">
                {entry.amount.toLocaleString("fr-FR")} FCFA
                <span className="ml-2 text-[11px] font-semibold text-white/45">{entry.date ? formatDate(entry.date) : ""}</span>
              </p>
              {entry.invoice && entry.orderId && (
                <a
                  href={`/api/invoices/${encodeURIComponent(entry.orderId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  className="inline-flex min-h-11 items-center rounded-full border border-[var(--gold)]/40 px-3 text-xs font-bold text-[var(--gold)]"
                >
                  Télécharger la facture
                </a>
              )}
            </div>
            <p className="mt-2 font-mono text-[10px] text-white/40">Réf. {entry.id}</p>
          </article>
        );
      })}
    </div>

    {selectedOrder && (
      <ClientOrderDetailsModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />
    )}
    </>
  );
}
