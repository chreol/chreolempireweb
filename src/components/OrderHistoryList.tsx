"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useHistory } from "@/contexts/HistoryContext";
import { loadClientInfo } from "@/lib/clientInfo";
import ClientOrderDetailsModal, {
  CLIENT_STATUS_BADGE,
  toClientOrder,
  type ClientOrderView,
} from "@/components/ClientOrderDetailsModal";

type OrderCard = ClientOrderView & {
  waText?: string;
  currency?: string;
  isLocalOnly?: boolean;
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

    const loadOrders = () => {
      const params = new URLSearchParams();
      if (email) params.set("email", email);
      if (sessionUserId) params.set("userId", sessionUserId);
      params.set("_t", String(Date.now()));
      fetch(`/api/orders?${params.toString()}`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((rows: unknown) => {
          if (cancelled || !Array.isArray(rows)) return;
          const list = rows as Array<Record<string, unknown>>;
          setOrders(list.map((row) => toClientOrder(row)));
        })
        .catch(() => {
          // Conserver l'état courant en cas d'erreur réseau transitoire
        })
        .finally(() => {
          if (!cancelled) setFetchedKey(requestKey);
        });
    };

    loadOrders();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") loadOrders();
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") loadOrders();
    }, 10000);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [email, requestKey, sessionEmail, sessionUserId, status]);

  const updateLocalOrder = useCallback((updated: ClientOrderView) => {
    setOrders((prev) =>
      prev.map((item) =>
        item.orderId && updated.orderId && item.orderId.toLowerCase() === updated.orderId.toLowerCase()
          ? { ...item, ...updated }
          : item,
      ),
    );
  }, []);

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

  return { orders: visibleOrders, loading, authenticated, updateLocalOrder };
}

export default function OrderHistoryList({ embedded = false }: { embedded?: boolean }) {
  const { t } = useLanguage();
  const { orders, loading, authenticated, updateLocalOrder } = useClientOrders();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = selectedOrderId
    ? orders.find((o) => (o.orderId || o.id) === selectedOrderId) ?? null
    : null;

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
        const style = CLIENT_STATUS_BADGE[entry.status];
        return (
          <article
            key={entry.orderId || entry.id}
            onClick={() => setSelectedOrderId(entry.orderId || entry.id)}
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
      <ClientOrderDetailsModal
        order={selectedOrder}
        onClose={() => setSelectedOrderId(null)}
        onOrderUpdated={updateLocalOrder}
      />
    )}
    </>
  );
}
