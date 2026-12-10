"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import OrderDetailsModal from "@/components/admin/OrderDetailsModal";
import AdminShell from "@/components/admin/AdminShell";
import { patchForWorkflow, workflowOf, type OrderWorkflow } from "@/lib/orderWorkflow";
import { SERVICE_LABEL, SERVICES, isPayoutService, orderServiceKey } from "@/lib/orderService";
import { parseGiftCardItemValue, presentTransaction } from "@/lib/transactionPresenter";

const SERVICES_LIST = SERVICES;

function paymentRecorded(order: { payment_status?: string | null }): boolean {
  const payment = (order.payment_status ?? "").trim().toLowerCase();
  return payment === "paid" || payment === "payee" || payment === "payée" || payment === "auto";
}

function isCollected(order: { status: string; payment_status?: string | null }): boolean {
  return workflowOf(order.status, order.payment_status) === "DELIVERED";
}

function isPaidOpen(order: { status: string; payment_status?: string | null }): boolean {
  const flow = workflowOf(order.status, order.payment_status);
  if (flow === "DELIVERED" || flow === "CANCELLED") return false;
  return flow === "PAID" || paymentRecorded(order);
}

function sumTotals(list: { total: number }[]): number {
  return list.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
}

function sumIncoming(list: Order[]): number {
  return list.reduce((sum, order) => sum + (isPayoutService(order) ? 0 : (Number(order.total) || 0)), 0);
}

function formatFcfa(value: number): string {
  return `${value.toLocaleString("fr-FR")} F`;
}

function buildServiceRows(list: Order[]) {
  return ["cartes-cadeaux", "crypto", "paypal", "coupons", "uba", "factures", "transfert", "autre"].map(key => {
    const group = list.filter(order => orderServiceKey(order) === key);
    return {
      key,
      label: SERVICE_LABEL[key],
      count: group.length,
      waiting: sumTotals(group.filter(order => workflowOf(order.status, order.payment_status) === "PENDING")),
      paid: sumIncoming(group.filter(isPaidOpen)),
      collected: sumIncoming(group.filter(isCollected)),
    };
  }).filter(row => row.count > 0);
}

function ServiceBreakdown({
  rows,
  active,
  onPick,
}: {
  rows: ReturnType<typeof buildServiceRows>;
  active?: string;
  onPick?: (key: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="mb-4 rounded-2xl bg-[#111111] px-4 py-6 text-center text-sm text-white/50">Aucune commande pour ce filtre.</p>;
  }
  return (
    <div className="mb-4 overflow-x-auto rounded-2xl bg-[#111111]" style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-[0.12em] text-white/40">
            <th className="px-4 py-3 font-bold">Service</th>
            <th className="px-4 py-3 font-bold">Commandes</th>
            <th className="px-4 py-3 font-bold">En attente</th>
            <th className="px-4 py-3 font-bold">Payé</th>
            <th className="px-4 py-3 font-bold">Encaissé</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const on = active === row.key;
            return (
              <tr key={row.key} style={{ boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.06)", background: on ? "rgba(201,168,76,0.1)" : "transparent" }}>
                <td className="px-4 py-2">
                  {onPick ? (
                    <button type="button" onClick={() => onPick(on ? "all" : row.key)} className="min-h-11 text-left font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96]">
                      {row.label}
                    </button>
                  ) : <span className="font-bold">{row.label}</span>}
                </td>
                <td className="px-4 py-2 tabular-nums text-white/80">{row.count}</td>
                <td className="px-4 py-2 tabular-nums text-white/55">{formatFcfa(row.waiting)}</td>
                <td className="px-4 py-2 tabular-nums text-[#93C5FD]">{formatFcfa(row.paid)}</td>
                <td className="px-4 py-2 tabular-nums font-bold text-[var(--gold)]">{formatFcfa(row.collected)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="px-4 py-3 text-xs text-white/45">Payé : réglé et pas encore livré. Encaissé : livré.{onPick ? " Cliquer un service filtre la liste." : ""}</p>
    </div>
  );
}

interface PromoCode {
  id: string;
  code: string;
  type: "percent" | "fixed";
  value: number;
  min_order: number;
  max_uses: number;
  uses: number;
  active: boolean;
  expires_at?: string;
  description?: string;
  created_at?: string;
}

interface Offer {
  id: string;
  title: string;
  description: string;
  price: number;
  promo_price?: number;
  service: string;
  currency: string;
  badge?: string;
  active: boolean;
  expires_at?: string;
  wa_prefill?: string;
  created_at?: string;
}

interface Order {
  id: string;
  summary: string;
  total: number;
  payment_method: string;
  client_name: string;
  client_email: string;
  client_phone: string;
  status: "pending" | "done" | "cancelled" | string;
  payment_status?: string | null;
  created_at: string;
  proof_url?: string | null;
  cost?: number | null;
  profit?: number | null;
  payout?: number | null;
  details?: {
    sourceUrl?: string;
    service?: string;
    flow?: string | null;
    is_payout_service?: boolean;
    items?: { name: string; qty: number; price: number; amount?: string; details?: string }[];
    operatorFee?: number;
    operatorFeeLabel?: string;
    serviceTotal?: number;
    cost?: number;
    profit?: number;
    payout?: number;
    internalNote?: string;
    payment_label?: string;
    payment_details?: Record<string, string>;
    payment_proof_url?: string | null;
  };
}

const STATUS_LABEL: Record<string, { label: string; color: string; bg: string }> = {
  pending:   { label: "En attente", color: "#F59E0B", bg: "#FEF3C7" },
  done:      { label: "Traité",     color: "#10B981", bg: "#D1FAE5" },
  cancelled: { label: "Annulé",     color: "#EF4444", bg: "#FEE2E2" },
};

interface Client {
  key: string; name: string; email: string; phone: string;
  orders: number; doneOrders: number; totalSpent: number;
  points: number; tier: string; lastOrder: string | null;
}
interface ClientStats {
  totalClients: number; totalRevenue: number; avgBasket: number;
  gold: number; silver: number; bronze: number;
}
const TIER_STYLE: Record<string, { color: string; bg: string }> = {
  Or:     { color: "#B45309", bg: "#FEF3C7" },
  Argent: { color: "#6B7280", bg: "#F3F4F6" },
  Bronze: { color: "#92400E", bg: "#FFEDD5" },
};

function formatDate(d: string) {
  return new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

const SECTIONS = ["orders", "clients", "offers", "promo", "campaign", "report", "analytics"] as const;
type Section = (typeof SECTIONS)[number];

const SECTION_COPY: Record<Section, { title: string; text: string }> = {
  orders: { title: "Commandes", text: "Payé : le client a réglé, la livraison n’est pas faite. Encaissé : la commande est livrée. Le tableau sépare ces montants par service." },
  clients: { title: "Clients", text: "Classement par montant déjà encaissé. Or à partir de 200 000 F, Argent à partir de 50 000 F." },
  offers: { title: "Offres", text: "Une offre active est publiée tout de suite sur /promo et dans la bannière. La désactiver ou la supprimer la retire du site." },
  promo: { title: "Codes promo", text: "Un code actif s'affiche sur /promo et reste utilisable au paiement. 0 utilisation max signifie illimité. Le supprimer le retire du site." },
  campaign: { title: "Messages", text: "L'email part à tous les clients du filtre. WhatsApp ouvre une conversation, une par client." },
  report: { title: "Exports", text: "Rapport par service, puis export CSV. Payé et encaissé ne sont pas additionnés." },
  analytics: { title: "Statistiques", text: "Les visites détaillées restent dans Vercel et Google. Ici, seulement les raccourcis." },
};

function AdminDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get("section");
  const tab: Section = SECTIONS.includes(requested as Section) ? (requested as Section) : "orders";
  const [orders, setOrders]         = useState<Order[]>([]);
  const [statusFilter, setFilter]   = useState("all");
  const [loading, setLoading]       = useState(true);
  const [actionId, setActionId]     = useState<string | null>(null);
  const [analytics, setAnalytics]   = useState<{ configured: boolean; pages?: unknown; events?: unknown } | null>(null);
  // Promo codes
  const [promos, setPromos]           = useState<PromoCode[]>([]);
  const [promoForm, setPromoForm]     = useState<Partial<PromoCode>>({ type: "percent", value: 10, min_order: 0, max_uses: 0 });
  const [promoMsg, setPromoMsg]       = useState("");
  // Clients / loyalty
  const [clients, setClients]         = useState<Client[]>([]);
  const [clientStats, setClientStats] = useState<ClientStats | null>(null);
  // Report
  const [reportMonth, setReportMonth] = useState("");
  // WhatsApp broadcast
  const [waMessage, setWaMessage]     = useState("");
  const [waPhones, setWaPhones]       = useState<{ phone: string; name: string }[]>([]);
  // Campaign
  const [campSubject, setCampSubject] = useState("");
  const [campBody, setCampBody]       = useState("");
  const [campFilter, setCampFilter]   = useState("");
  const [campResult, setCampResult]   = useState<{ sent?: number; error?: string } | null>(null);
  const [campLoading, setCampLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkWorkflow, setBulkWorkflow] = useState<OrderWorkflow>("PROCESSING");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const [detail, setDetail] = useState<Order | null>(null);
  const [offers, setOffers]             = useState<Offer[]>([]);
  const [offerLoading, setOfferLoading] = useState(false);
  const [offerForm, setOfferForm]       = useState<Partial<Offer>>({ currency: "FCFA", active: true, service: "cartes-cadeaux" });
  const [offerMsg, setOfferMsg]         = useState("");
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/orders?status=all&limit=1000", { cache: "no-store" });
      if (res.status === 401) { router.push("/admin/login"); return; }
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        console.error("[admin] fetchOrders error:", res.status, data);
        setOrders([]);
        return;
      }
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("[admin] fetchOrders exception:", err);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [router]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement des commandes (setLoading dans fetchOrders)
  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  useEffect(() => {
    fetch("/api/admin/users?count=1")
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (typeof data?.total === "number") setSubscriberCount(data.total);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === "analytics" && !analytics) {
      fetch("/api/admin/analytics").then(r => r.json()).then(setAnalytics);
    }
    if (tab === "offers" && offers.length === 0) {
      fetch("/api/admin/offers").then(r => r.json()).then(d => setOffers(Array.isArray(d) ? d : []));
    }
    if (tab === "promo") {
      fetch("/api/admin/promo").then(r => r.json()).then(d => setPromos(Array.isArray(d) ? d : []));
    }
    if (tab === "clients" && clients.length === 0) {
      fetch("/api/admin/clients").then(r => r.json()).then(d => {
        setClients(Array.isArray(d.clients) ? d.clients : []);
        setClientStats(d.stats ?? null);
      });
    }
  }, [tab, analytics, offers.length, clients.length]);

  useEffect(() => {
    if (tab === "clients") router.replace("/admin/clients");
  }, [tab, router]);

  function downloadReport(format: "csv") {
    const params = new URLSearchParams({ format });
    if (reportMonth) params.set("month", reportMonth);
    window.open(`/api/admin/report?${params}`, "_blank");
  }

  async function loadWaPhones() {
    const res = await fetch("/api/admin/clients");
    const d = await res.json();
    const list = (Array.isArray(d.clients) ? d.clients : [])
      .filter((c: Client) => c.phone && c.phone.replace(/\D/g, "").length >= 9)
      .map((c: Client) => ({ phone: c.phone.replace(/\D/g, ""), name: c.name }));
    setWaPhones(list);
  }

  async function createPromo(e: React.FormEvent) {
    e.preventDefault();
    setPromoMsg("");
    const res = await fetch("/api/admin/promo", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(promoForm),
    });
    if (res.ok) {
      setPromoMsg("✅ Code publié sur /promo");
      setPromoForm({ type: "percent", value: 10, min_order: 0, max_uses: 0 });
      fetch("/api/admin/promo").then(r => r.json()).then(d => setPromos(Array.isArray(d) ? d : []));
    } else { setPromoMsg("❌ Erreur création"); }
  }

  async function deletePromo(id: string) {
    if (!confirm("Supprimer ce code ?")) return;
    await fetch("/api/admin/promo", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setPromos(p => p.filter(c => c.id !== id));
  }

  async function sendCampaign(e: React.FormEvent) {
    e.preventDefault();
    setCampLoading(true); setCampResult(null);
    const res = await fetch("/api/admin/campaign", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: campSubject, htmlContent: campBody, filterService: campFilter || undefined }),
    });
    const data = await res.json();
    setCampResult(data); setCampLoading(false);
  }

  async function createOffer(e: React.FormEvent) {
    e.preventDefault();
    setOfferLoading(true); setOfferMsg("");
    const res = await fetch("/api/admin/offers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(offerForm),
    });
    setOfferLoading(false);
    if (res.ok) {
      setOfferMsg("✅ Offre publiée sur /promo");
      setOfferForm({ currency: "FCFA", active: true, service: "cartes-cadeaux" });
      fetch("/api/admin/offers").then(r => r.json()).then(d => setOffers(Array.isArray(d) ? d : []));
    } else {
      setOfferMsg("❌ Erreur lors de la création");
    }
  }

  async function toggleOffer(id: string, active: boolean) {
    await fetch("/api/admin/offers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, active }),
    });
    setOffers(prev => prev.map(o => o.id === id ? { ...o, active } : o));
  }

  async function deleteOffer(id: string) {
    if (!confirm("Supprimer cette offre ?")) return;
    await fetch("/api/admin/offers", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setOffers(prev => prev.filter(o => o.id !== id));
  }

  async function updateWorkflow(id: string, workflow: OrderWorkflow) {
    setActionId(id);
    const res = await fetch("/api/admin/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, workflow }),
    });
    if (res.ok) {
      const patch = patchForWorkflow(workflow);
      setOrders(prev => prev.map(o => o.id === id ? { ...o, status: patch.status, payment_status: patch.payment_status ?? o.payment_status } : o));
    }
    setActionId(null);
    fetchOrders();
  }

  async function updateStatus(id: string, status: "done" | "cancelled") {
    await updateWorkflow(id, status === "done" ? "DELIVERED" : "CANCELLED");
  }

  async function deleteSelected() {
    if (selectedIds.length === 0 || bulkBusy) return;
    if (!confirm(`Supprimer définitivement ${selectedIds.length} commande(s) ?`)) return;
    setBulkBusy(true);
    try {
      const response = await fetch("/api/admin/orders/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      if (!response.ok) return;
      const removed = new Set(selectedIds);
      setOrders(prev => prev.filter(order => !removed.has(order.id)));
      setSelectedIds([]);
      if (expandedId && removed.has(expandedId)) setExpandedId(null);
      if (detail && removed.has(detail.id)) setDetail(null);
    } finally {
      setBulkBusy(false);
    }
  }

  async function deleteOrder(id: string) {
    if (!confirm("Supprimer définitivement cette commande ?")) return;
    const res = await fetch("/api/admin/orders/delete", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setOrders(prev => prev.filter(o => o.id !== id));
      setSelectedIds(prev => prev.filter(value => value !== id));
      if (expandedId === id) setExpandedId(null);
    }
  }

  const BULK_LABEL: Record<OrderWorkflow, string> = {
    PENDING: "En attente",
    PROCESSING: "En cours de traitement",
    PAID: "Payée",
    DELIVERED: "Livrée",
    CANCELLED: "Annulée",
  };

  async function applyBulk(workflow: OrderWorkflow) {
    if (selectedIds.length === 0 || bulkBusy) return;
    if (!confirm(`Passer ${selectedIds.length} commande(s) au statut « ${BULK_LABEL[workflow]} » ?`)) return;
    setBulkBusy(true);
    setBulkError("");
    try {
      const response = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds, workflow }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setBulkError(typeof data?.error === "string" ? data.error : "Mise à jour impossible.");
        return;
      }
      const patch = patchForWorkflow(workflow);
      setOrders(prev => prev.map(order => selectedIds.includes(order.id)
        ? { ...order, status: patch.status, payment_status: patch.payment_status ?? order.payment_status }
        : order));
      setSelectedIds([]);
    } catch {
      setBulkError("Mise à jour impossible.");
    } finally {
      setBulkBusy(false);
    }
  }

  const counts = {
    all:       orders.length,
    pending:   orders.filter(o => workflowOf(o.status, o.payment_status) === "PENDING").length,
    processing: orders.filter(o => workflowOf(o.status, o.payment_status) === "PROCESSING").length,
    paid:      orders.filter(isPaidOpen).length,
    delivered: orders.filter(o => workflowOf(o.status, o.payment_status) === "DELIVERED").length,
  };
  const q = query.trim().toLowerCase();
  const minValue = minAmount.trim() === "" ? null : Number(minAmount);
  const maxValue = maxAmount.trim() === "" ? null : Number(maxAmount);
  const scopedOrders = orders.filter(order => {
    const flow = workflowOf(order.status, order.payment_status);
    if (statusFilter === "pending" && flow !== "PENDING") return false;
    if (statusFilter === "processing" && flow !== "PROCESSING") return false;
    if (statusFilter === "paid" && !isPaidOpen(order)) return false;
    if (statusFilter === "delivered" && !isCollected(order)) return false;
    const amount = Number(order.total) || 0;
    if (minValue !== null && !Number.isNaN(minValue) && amount < minValue) return false;
    if (maxValue !== null && !Number.isNaN(maxValue) && amount > maxValue) return false;
    if (!q) return true;
    const service = SERVICE_LABEL[orderServiceKey(order)] ?? "";
    const blob = [order.client_email, order.client_name, order.client_phone, order.id, order.summary, order.payment_method, service]
      .join(" ")
      .toLowerCase();
    return blob.includes(q);
  });
  const visibleOrders = serviceFilter === "all"
    ? scopedOrders
    : scopedOrders.filter(order => orderServiceKey(order) === serviceFilter);
  const pageCount = Math.max(1, Math.ceil(visibleOrders.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedOrders = visibleOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const serviceRows = buildServiceRows(scopedOrders);
  const reportOrders = orders.filter(order => !reportMonth || String(order.created_at ?? "").startsWith(reportMonth));
  const reportRows = buildServiceRows(reportOrders);

  const paidAmount = sumIncoming(orders.filter(isPaidOpen));
  const collectedAmount = sumIncoming(orders.filter(isCollected));

  const copy = SECTION_COPY[tab];

  return (
    <AdminShell subscriberCount={subscriberCount}>
      <div className="mb-6">
        <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">{copy.title}</h1>
        <p className="mt-1 max-w-2xl text-pretty text-sm text-white/60">{copy.text}</p>
      </div>

      {tab === "orders" && (
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {([
          { key: "all", label: "Toutes", value: String(counts.all), hint: "sur cette liste" },
          { key: "pending", label: "À traiter", value: String(counts.pending), hint: "paiement ou preuve" },
          { key: "processing", label: "En cours", value: String(counts.processing), hint: "en traitement" },
          { key: "paid", label: "Payées", value: formatFcfa(paidAmount), hint: `${counts.paid} réglées, pas livrées` },
          { key: "delivered", label: "Encaissées", value: formatFcfa(collectedAmount), hint: `${counts.delivered} livrées, hors décaissements` },
        ] as const).map(card => {
          const on = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setFilter(card.key)}
              className="rounded-2xl p-4 text-left transition-[transform,background-color] duration-150 ease-out active:scale-[0.96]"
              style={{
                background: on ? "rgba(201,168,76,0.14)" : "#111111",
                boxShadow: on
                  ? "0 0 0 1px rgba(201,168,76,0.65), 0 12px 30px rgba(0,0,0,0.28)"
                  : "0 0 0 1px rgba(255,255,255,0.08), 0 12px 30px rgba(0,0,0,0.22)",
              }}
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">{card.label}</p>
              <p className="mt-2 text-2xl font-black tabular-nums" style={{ color: on ? "var(--gold)" : "white" }}>{card.value}</p>
              <p className="mt-1 text-xs tabular-nums text-white/45">{card.hint}</p>
            </button>
          );
        })}
      </div>
      )}

      {tab === "orders" && (
        <>
          {/* Filter */}
          <div className="mb-4 flex flex-col gap-2">
            <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Nom, email, téléphone, service ou n° de commande"
              className="min-h-11 w-full rounded-xl px-4 text-sm text-white outline-none"
              style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            />
            <button onClick={fetchOrders} className="min-h-11 shrink-0 rounded-xl px-4 text-xs font-bold text-white/80 transition-transform duration-150 ease-out active:scale-[0.96]"
              style={{ background: "#161616", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
              Actualiser
            </button>
            <button onClick={() => window.open(`/api/admin/orders/export?status=${statusFilter === "delivered" ? "done" : statusFilter === "pending" ? "pending" : ""}`, "_blank")}
              className="min-h-11 shrink-0 rounded-xl px-4 text-xs font-bold text-black transition-transform duration-150 ease-out active:scale-[0.96]"
              style={{ background: "var(--gold)" }}>
              Exporter CSV
            </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={pageSize}
                onChange={event => { setPageSize(Number(event.target.value)); setPage(1); }}
                className="min-h-11 rounded-xl bg-[#111111] px-3 text-sm text-white outline-none"
                style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              >
                {[25, 50, 100, 150, 200].map(size => <option key={size} value={size}>{size} par page</option>)}
              </select>
              <select
                value={serviceFilter}
                onChange={event => setServiceFilter(event.target.value)}
                className="min-h-11 rounded-xl bg-[#111111] px-3 text-sm text-white outline-none"
                style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              >
                <option value="all">Tous les services</option>
                {SERVICES_LIST.map(key => <option key={key} value={key}>{SERVICE_LABEL[key]}</option>)}
              </select>
              <input
                type="number"
                min="0"
                value={minAmount}
                onChange={event => setMinAmount(event.target.value)}
                placeholder="Montant min (FCFA)"
                className="min-h-11 rounded-xl bg-[#111111] px-4 text-sm text-white outline-none tabular-nums"
                style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              />
              <input
                type="number"
                min="0"
                value={maxAmount}
                onChange={event => setMaxAmount(event.target.value)}
                placeholder="Montant max (FCFA)"
                className="min-h-11 rounded-xl bg-[#111111] px-4 text-sm text-white outline-none tabular-nums"
                style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              />
            </div>
          </div>

          <ServiceBreakdown rows={serviceRows} active={serviceFilter} onPick={setServiceFilter} />

          {selectedIds.length > 0 && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl bg-[#111111] p-4" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.35)" }}>
              <p className="text-sm font-black tabular-nums text-[var(--gold)]">{selectedIds.length} commande{selectedIds.length > 1 ? "s" : ""} sélectionnée{selectedIds.length > 1 ? "s" : ""}</p>
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                <select
                  value={bulkWorkflow}
                  onChange={event => setBulkWorkflow(event.target.value as OrderWorkflow)}
                  className="min-h-11 rounded-xl bg-black px-3 text-sm text-white outline-none"
                  style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
                >
                  {(Object.keys(BULK_LABEL) as OrderWorkflow[]).map(key => (
                    <option key={key} value={key}>{BULK_LABEL[key]}</option>
                  ))}
                </select>
                <button type="button" disabled={bulkBusy} onClick={() => applyBulk(bulkWorkflow)} className="min-h-11 rounded-xl bg-[var(--gold)] px-4 text-xs font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50">
                  {bulkBusy ? "Mise à jour..." : "Modifier"}
                </button>
                <button type="button" disabled={bulkBusy} onClick={() => applyBulk("PROCESSING")} className="min-h-11 rounded-xl px-4 text-xs font-bold text-[var(--gold)] transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.45)" }}>
                  En cours de traitement
                </button>
                <button type="button" disabled={bulkBusy} onClick={() => applyBulk("DELIVERED")} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50" style={{ background: "#059669" }}>
                  Livrée
                </button>
                <button type="button" disabled={bulkBusy} onClick={() => applyBulk("CANCELLED")} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50" style={{ background: "#DC2626" }}>
                  Annuler
                </button>
                <button type="button" disabled={bulkBusy} onClick={deleteSelected} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50" style={{ background: "#991B1B" }}>
                  Supprimer la sélection
                </button>
                <button type="button" onClick={() => setSelectedIds([])} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white/60 transition-transform duration-150 ease-out active:scale-[0.96]">
                  Effacer
                </button>
              </div>
              {bulkError && <p className="text-xs text-red-400">{bulkError}</p>}
            </div>
          )}

          {/* Orders list */}
          {loading ? (
            <div className="text-center py-16" style={{ color: "var(--text-muted)" }}>Chargement...</div>
          ) : visibleOrders.length === 0 ? (
            <div className="text-center py-16 rounded-2xl" style={{ background: "var(--bg-card)", color: "var(--text-muted)" }}>
              Aucune commande trouvée
            </div>
          ) : (
            <>
            <div className="flex flex-col gap-3">
              <label className="flex min-h-10 w-fit items-center gap-3 px-1 text-xs font-bold text-white/70">
                <input
                  type="checkbox"
                  checked={pagedOrders.length > 0 && pagedOrders.every(order => selectedIds.includes(order.id))}
                  onChange={() => {
                    const ids = pagedOrders.map(order => order.id);
                    const allOn = ids.every(id => selectedIds.includes(id));
                    setSelectedIds(allOn ? selectedIds.filter(id => !ids.includes(id)) : [...new Set([...selectedIds, ...ids])]);
                  }}
                  className="h-4 w-4 accent-[var(--gold)]"
                />
                Sélectionner cette page
              </label>
              {pagedOrders.map(order => {
                const flow = workflowOf(order.status, order.payment_status);
                const st = flow === "PAID"
                  ? { label: "Payée", color: "#1D4ED8", bg: "#DBEAFE" }
                  : flow === "PROCESSING"
                    ? { label: "En cours", color: "#C9A84C", bg: "#C9A84C22" }
                    : flow === "DELIVERED"
                    ? { label: isPayoutService(order) ? "Client payé" : "Livrée", color: "#10B981", bg: "#D1FAE5" }
                    : flow === "CANCELLED"
                      ? STATUS_LABEL.cancelled
                      : STATUS_LABEL.pending;
                const expanded = expandedId === order.id;
                const presented = presentTransaction(order, "admin");
                const giftCardValue = presented.category === "GIFT_CARD" ? presented.valueLabel : "";
                const summaryText =
                  giftCardValue && order.summary && !order.summary.includes(giftCardValue)
                    ? `${order.summary} — Valeur : ${giftCardValue}`
                    : order.summary || (giftCardValue ? `Valeur : ${giftCardValue}` : "");
                return (
                  <div key={order.id} className="rounded-2xl overflow-hidden"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                    {/* Row */}
                    <div className="flex items-center gap-3 p-4 cursor-pointer" onClick={() => setExpandedId(expanded ? null : order.id)}>
                      <label className="flex h-10 w-10 shrink-0 items-center justify-center" onClick={event => event.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(order.id)}
                          onChange={() => setSelectedIds(prev => prev.includes(order.id) ? prev.filter(id => id !== order.id) : [...prev, order.id])}
                          aria-label={`Sélectionner ${order.id.slice(-8).toUpperCase()}`}
                          className="h-4 w-4 accent-[var(--gold)]"
                        />
                      </label>
                      {/* Status */}
                      <span className="text-xs font-black px-2 py-1 rounded-full shrink-0"
                        style={{ background: st.bg, color: st.color }}>
                        {st.label}
                      </span>
                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-black text-white text-sm">#{order.id.slice(-8).toUpperCase()}</p>
                          <p className="text-xs font-bold" style={{ color: "var(--gold)" }}>
                            {order.total?.toLocaleString("fr-FR")} FCFA
                          </p>
                          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{SERVICE_LABEL[orderServiceKey(order)]}</p>
                          {giftCardValue && (
                            <span
                              className="text-xs font-bold px-2 py-0.5 rounded-full"
                              style={{ background: "rgba(201,168,76,0.14)", color: "var(--gold)" }}
                            >
                              Valeur : {giftCardValue}
                            </span>
                          )}
                          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{order.payment_method}</p>
                        </div>
                        <p className="text-xs truncate mt-0.5" style={{ color: "var(--text-secondary)" }}>
                          {order.client_name} · {order.client_email || order.client_phone}
                        </p>
                        <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{summaryText}</p>
                      </div>
                      {/* Date */}
                      <p className="text-xs shrink-0 hidden sm:block" style={{ color: "var(--text-muted)" }}>
                        {order.created_at ? formatDate(order.created_at) : "—"}
                      </p>
                      {/* Chevron */}
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); setDetail(order); }}
                        className="shrink-0 text-xs px-3 py-1.5 rounded-full font-bold active:scale-[0.96]"
                        style={{ background: "#C9A84C22", color: "var(--gold)", border: "1px solid #C9A84C55", transition: "scale 150ms" }}
                      >
                        Détails
                      </button>
                      <span style={{ color: "var(--text-muted)" }}>{expanded ? "▲" : "▼"}</span>
                    </div>

                    {/* Expanded */}
                    {expanded && (
                      <div className="px-4 pb-4 pt-0 border-t flex flex-col gap-3" style={{ borderColor: "var(--border)" }}>
                        {/* Items */}
                        {order.details?.items && order.details.items.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>Articles</p>
                            {order.details.items.map((item, i) => {
                              const itemValue =
                                presented.category === "GIFT_CARD"
                                  ? parseGiftCardItemValue(item as Record<string, unknown>) || (i === 0 ? giftCardValue : "")
                                  : "";
                              return (
                                <div key={i} className="py-1" style={{ borderBottom: "1px solid var(--border)" }}>
                                  <div className="flex justify-between text-sm" style={{ color: "var(--text-secondary)" }}>
                                    <span>{item.name} ×{item.qty}</span>
                                    <span className="font-bold" style={{ color: "var(--gold)" }}>
                                      {(item.price * item.qty).toLocaleString("fr-FR")} F
                                    </span>
                                  </div>
                                  {itemValue && (
                                    <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                                      Valeur : <span className="font-bold text-white">{itemValue}</span>
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Coût, Bénéfice, Payout */}
                        {(() => {
                          const shownCost = Number(order.cost ?? order.details?.cost ?? 0);
                          const shownProfit = Number(order.profit ?? order.details?.profit ?? (Number(order.total || 0) - shownCost));
                          const shownPayout = Number(order.payout ?? order.details?.payout ?? 0);
                          return (
                            <div className="grid grid-cols-3 gap-2 pt-2 text-xs tabular-nums">
                              <div className="rounded-xl px-3 py-2" style={{ background: "#111111", border: "1px solid var(--border)" }}>
                                <p style={{ color: "var(--text-muted)" }}>Coût réel</p>
                                <p className="font-bold text-white mt-0.5">{shownCost.toLocaleString("fr-FR")} F</p>
                              </div>
                              <div className="rounded-xl px-3 py-2" style={{ background: "#111111", border: "1px solid var(--border)" }}>
                                <p style={{ color: "var(--text-muted)" }}>Bénéfice</p>
                                <p className="font-bold mt-0.5" style={{ color: "var(--gold)" }}>{shownProfit.toLocaleString("fr-FR")} F</p>
                              </div>
                              <div className="rounded-xl px-3 py-2" style={{ background: "#111111", border: "1px solid var(--border)" }}>
                                <p style={{ color: "var(--text-muted)" }}>Payout</p>
                                <p className="font-bold text-white mt-0.5">{shownPayout.toLocaleString("fr-FR")} F</p>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Source */}
                        {order.details?.sourceUrl && (
                          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                            Source : <a href={order.details.sourceUrl} target="_blank" rel="noopener noreferrer"
                              className="underline" style={{ color: "var(--gold)" }}>{order.details.sourceUrl}</a>
                          </p>
                        )}

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <select
                            aria-label={`Statut de ${order.id.slice(-8).toUpperCase()}`}
                            value={flow}
                            disabled={actionId === order.id}
                            onChange={e => updateWorkflow(order.id, e.target.value as OrderWorkflow)}
                            className="min-h-10 rounded-xl px-3 text-xs font-bold text-white outline-none disabled:opacity-50"
                            style={{ background: "#111111", border: "1px solid var(--border)" }}
                          >
                            {(Object.keys(BULK_LABEL) as OrderWorkflow[]).map(key => (
                              <option key={key} value={key}>{BULK_LABEL[key]}</option>
                            ))}
                          </select>
                          {flow !== "DELIVERED" && flow !== "CANCELLED" && (
                            <>
                              <button onClick={() => updateStatus(order.id, "done")}
                                disabled={actionId === order.id}
                                className="flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black text-white transition-opacity hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
                                style={{ background: "#059669" }}>
                                {actionId === order.id ? "..." : "✅ Traité"}
                              </button>
                              <button onClick={() => updateStatus(order.id, "cancelled")}
                                disabled={actionId === order.id}
                                className="flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black text-white transition-opacity hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
                                style={{ background: "#DC2626" }}>
                                {actionId === order.id ? "..." : "❌ Annuler"}
                              </button>
                            </>
                          )}
                          {order.client_phone && (
                            <a href={`https://wa.me/${order.client_phone.replace(/\D/g, "")}`}
                              target="_blank" rel="noopener noreferrer"
                              className="shrink-0 px-4 py-2.5 rounded-xl text-sm font-black text-white flex items-center justify-center"
                              style={{ background: "#25D366" }}>
                              💬
                            </a>
                          )}
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => deleteOrder(order.id)}
                            disabled={actionId === order.id}
                            className="flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white transition-opacity hover:opacity-85 disabled:opacity-50 whitespace-nowrap flex items-center justify-center gap-2"
                            style={{ background: "#991B1B" }}
                          >
                            🗑️ Supprimer
                          </button>
                        </div>

                        {/* ── Preuve de paiement ── */}
                        {(() => {
                          const proofUrl = order.proof_url || (typeof order.details?.payment_proof_url === "string" ? order.details.payment_proof_url : "");
                          if (proofUrl) {
                            return (
                              <div className="mt-2 rounded-xl overflow-hidden" style={{ border: "1px solid #10B98144" }}>
                                <div className="flex items-center justify-between gap-2 px-3 py-2" style={{ background: "#10B98114" }}>
                                  <p className="text-xs font-black" style={{ color: "#10B981" }}>📎 Preuve de paiement</p>
                                  <a
                                    href={proofUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center rounded-full px-3 py-1 text-xs font-black text-black"
                                    style={{ background: "var(--gold)" }}
                                  >
                                    Voir la capture
                                  </a>
                                </div>
                                <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="block">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={proofUrl}
                                    alt="Preuve paiement"
                                    className="w-full max-h-40 object-contain"
                                    style={{ background: "var(--bg-elevated)" }}
                                  />
                                </a>
                              </div>
                            );
                          }
                          if (order.status === "pending") {
                            return (
                              <div className="mt-2 px-3 py-2 rounded-xl text-xs flex items-center justify-between"
                                style={{ background: "#F59E0B11", border: "1px solid #F59E0B33" }}>
                                <span style={{ color: "#F59E0B" }}>⏳ En attente de preuve de paiement</span>
                                <a
                                  href={`/confirmer-paiement?order=${order.id}`}
                                  target="_blank" rel="noopener noreferrer"
                                  className="text-[10px] font-bold underline" style={{ color: "#F59E0B" }}>
                                  Lien client →
                                </a>
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs tabular-nums text-white/50">
                {visibleOrders.length === 0 ? "0" : `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, visibleOrders.length)}`} sur {visibleOrders.length}
              </p>
              <div className="flex items-center gap-2">
                <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-40" style={{ background: "#161616" }}>
                  Précédent
                </button>
                <span className="min-w-16 text-center text-xs font-bold tabular-nums text-white/70">{currentPage} / {pageCount}</span>
                <button type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-40" style={{ background: "#161616" }}>
                  Suivant
                </button>
              </div>
            </div>
            </>
          )}
        </>
      )}

      {tab === "clients" && (
        <p className="text-sm text-white/60">Ouverture des clients…</p>
      )}

      {tab === "report" && (
        <div className="flex flex-col gap-5">
          <ServiceBreakdown rows={reportRows} />
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-1">📄 Export des commandes</p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Téléchargez vos commandes au format CSV (ouvrable dans Excel / Google Sheets). Laissez le mois vide pour tout exporter.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>MOIS (optionnel)</label>
                <input type="month" value={reportMonth} onChange={e => setReportMonth(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <button onClick={() => downloadReport("csv")}
                className="px-6 py-2.5 rounded-full font-black text-black text-sm hover:opacity-85 whitespace-nowrap"
                style={{ background: "var(--gold)" }}>
                ⬇️ Télécharger CSV
              </button>
            </div>
          </div>

          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-1">🖨️ Rapport imprimable (PDF)</p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Ouvre une version imprimable de cette page. Utilisez « Imprimer → Enregistrer en PDF » de votre navigateur.
            </p>
            <button onClick={() => window.print()}
              className="px-6 py-2.5 rounded-full font-black text-sm hover:opacity-85"
              style={{ background: "var(--bg-elevated)", color: "var(--text-primary)", border: "1px solid var(--border)" }}>
              🖨️ Imprimer / Enregistrer en PDF
            </button>
          </div>
        </div>
      )}

      {tab === "promo" && (
        <div className="flex flex-col gap-6">
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-4">➕ Créer un code promo</p>
            <form onSubmit={createPromo} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>CODE *</label>
                <input required value={promoForm.code ?? ""} onChange={e => setPromoForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                  placeholder="ex: PROMO20" className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none font-mono"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>TYPE</label>
                <select value={promoForm.type ?? "percent"} onChange={e => setPromoForm(p => ({ ...p, type: e.target.value as "percent"|"fixed" }))}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                  <option value="percent">% Pourcentage</option>
                  <option value="fixed">FCFA fixe</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>
                  VALEUR ({promoForm.type === "percent" ? "%" : "FCFA"}) *
                </label>
                <input required type="number" min="1" value={promoForm.value ?? ""} onChange={e => setPromoForm(p => ({ ...p, value: +e.target.value }))}
                  placeholder={promoForm.type === "percent" ? "ex: 10" : "ex: 1000"}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>COMMANDE MINIMUM (FCFA)</label>
                <input type="number" min="0" value={promoForm.min_order ?? 0} onChange={e => setPromoForm(p => ({ ...p, min_order: +e.target.value }))}
                  placeholder="0 = pas de minimum"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>UTILISATIONS MAX (0 = illimité)</label>
                <input type="number" min="0" value={promoForm.max_uses ?? 0} onChange={e => setPromoForm(p => ({ ...p, max_uses: +e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>EXPIRATION (optionnel)</label>
                <input type="datetime-local" value={promoForm.expires_at ?? ""} onChange={e => setPromoForm(p => ({ ...p, expires_at: e.target.value || undefined }))}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>DESCRIPTION</label>
                <input value={promoForm.description ?? ""} onChange={e => setPromoForm(p => ({ ...p, description: e.target.value || undefined }))}
                  placeholder="ex: -10% pour les nouveaux clients"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div className="sm:col-span-2 flex items-center gap-3">
                <button type="submit" className="px-8 py-3 rounded-full font-black text-black text-sm hover:opacity-85" style={{ background: "var(--gold)" }}>
                  ➕ Créer le code
                </button>
                {promoMsg && <p className="text-sm font-bold" style={{ color: promoMsg.startsWith("✅") ? "#10B981" : "#EF4444" }}>{promoMsg}</p>}
              </div>
            </form>
          </div>
          <div>
            <p className="font-bold text-white mb-3">Codes actifs ({promos.length})</p>
            {promos.length === 0 ? (
              <p className="text-sm text-center py-8 rounded-2xl" style={{ background: "var(--bg-card)", color: "var(--text-muted)" }}>Aucun code créé</p>
            ) : (
              <div className="flex flex-col gap-2">
                {promos.map(p => (
                  <div key={p.id} className="flex items-center gap-3 p-4 rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black font-mono text-white text-sm">{p.code}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full font-bold" style={{ background: "var(--gold)", color: "#0A0A0A" }}>
                          {p.type === "percent" ? `-${p.value}%` : `-${p.value.toLocaleString("fr-FR")} F`}
                        </span>
                        {p.max_uses > 0 && <span className="text-xs" style={{ color: "var(--text-muted)" }}>{p.uses}/{p.max_uses} utilisations</span>}
                        {p.min_order > 0 && <span className="text-xs" style={{ color: "var(--text-muted)" }}>min {p.min_order.toLocaleString("fr-FR")} F</span>}
                      </div>
                      {p.description && <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>{p.description}</p>}
                    </div>
                    <button onClick={() => deletePromo(p.id)} className="px-3 py-1.5 rounded-xl text-xs font-bold hover:opacity-75" style={{ background: "#EF444420", color: "#EF4444" }}>🗑️</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "campaign" && (
        <div className="flex flex-col gap-5">
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-1">📧 Campagne email</p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Envoie un email promotionnel à tous les clients passés (emails collectés lors des commandes).
            </p>
            <form onSubmit={sendCampaign} className="flex flex-col gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>SUJET *</label>
                <input required value={campSubject} onChange={e => setCampSubject(e.target.value)}
                  placeholder="ex: 🎉 Promo -15% ce weekend chez Chreol Empire !"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>FILTRER PAR SERVICE (optionnel)</label>
                <select value={campFilter} onChange={e => setCampFilter(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                  <option value="">Tous les clients</option>
                  {SERVICES_LIST.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>CONTENU HTML *</label>
                <textarea required value={campBody} onChange={e => setCampBody(e.target.value)}
                  placeholder="<p>Bonjour {{name}},</p><p>Profitez de <strong>-15%</strong> sur toutes les cartes cadeaux ce weekend...</p>"
                  rows={8}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none font-mono resize-y"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              <div className="flex items-center gap-3">
                <button type="submit" disabled={campLoading}
                  className="px-8 py-3 rounded-full font-black text-black text-sm hover:opacity-85 disabled:opacity-50"
                  style={{ background: "var(--gold)" }}>
                  {campLoading ? "Envoi en cours..." : "📤 Envoyer la campagne"}
                </button>
                {campResult && (
                  <p className="text-sm font-bold" style={{ color: campResult.error ? "#EF4444" : "#10B981" }}>
                    {campResult.error ? `❌ ${campResult.error}` : `✅ ${campResult.sent} email(s) envoyés`}
                  </p>
                )}
              </div>
            </form>
          </div>
          {/* WhatsApp broadcast */}
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-1">📱 Broadcast WhatsApp</p>
            <p className="text-xs mb-4" style={{ color: "var(--text-muted)" }}>
              Rédigez votre message promo, chargez vos clients, puis cliquez sur chaque lien pour envoyer (ouvre WhatsApp avec le message pré-rempli). Fonctionne sans API payante.
            </p>
            <textarea value={waMessage} onChange={e => setWaMessage(e.target.value)}
              placeholder="ex: 🔥 Promo Chreol Empire ! -15% sur toutes les cartes cadeaux ce weekend. Commandez vite : chreolempire.com"
              rows={3}
              className="w-full px-4 py-2.5 mb-3 rounded-xl text-white text-sm outline-none resize-none"
              style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
            <button onClick={loadWaPhones} disabled={!waMessage.trim()}
              className="px-6 py-2.5 rounded-full font-black text-black text-sm hover:opacity-85 disabled:opacity-50"
              style={{ background: "var(--gold)" }}>
              👥 Charger les clients ({waPhones.length || "?"})
            </button>

            {waPhones.length > 0 && (
              <div className="mt-4 flex flex-col gap-2 max-h-80 overflow-y-auto">
                {waPhones.map(c => (
                  <a key={c.phone}
                    href={`https://wa.me/${c.phone}?text=${encodeURIComponent(waMessage)}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 p-3 rounded-xl transition-opacity hover:opacity-80"
                    style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                    <span className="text-sm truncate" style={{ color: "var(--text-secondary)" }}>{c.name} · +{c.phone}</span>
                    <span className="shrink-0 text-xs font-black px-3 py-1.5 rounded-lg text-white" style={{ background: "#25D366" }}>Envoyer 💬</span>
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Bot FAQ note */}
          <div className="rounded-2xl p-4" style={{ background: "#FFFBEB22", border: "1px solid #FDE68A44" }}>
            <p className="text-sm font-bold mb-1" style={{ color: "var(--gold)" }}>💬 Bot FAQ WhatsApp automatique</p>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Pour des réponses 100% automatiques (bot), il faut un compte <strong>WhatsApp Business API</strong> (Meta) ou un service comme Twilio/360dialog. Une fois le compte créé, je peux brancher un webhook qui répond automatiquement aux questions fréquentes. Dis-moi quand tu veux activer ça.
            </p>
          </div>
        </div>
      )}

      {tab === "offers" && (
        <div className="flex flex-col gap-6">
          {/* Formulaire création */}
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-4">➕ Nouvelle offre / produit</p>
            <form onSubmit={createOffer} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Titre */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>TITRE *</label>
                <input required value={offerForm.title ?? ""} onChange={e => setOfferForm(p => ({ ...p, title: e.target.value }))}
                  placeholder="ex: PSN 20€ Promo Spéciale"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Description */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>DESCRIPTION</label>
                <textarea value={offerForm.description ?? ""} onChange={e => setOfferForm(p => ({ ...p, description: e.target.value }))}
                  placeholder="ex: Carte PSN 20€ région Europe. Code livré en 15 min sur WhatsApp."
                  rows={2}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none resize-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Prix normal */}
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>PRIX NORMAL (FCFA) *</label>
                <input required type="number" min="0" value={offerForm.price ?? ""} onChange={e => setOfferForm(p => ({ ...p, price: +e.target.value }))}
                  placeholder="ex: 14500"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Prix promo */}
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>PRIX PROMO (optionnel)</label>
                <input type="number" min="0" value={offerForm.promo_price ?? ""} onChange={e => setOfferForm(p => ({ ...p, promo_price: e.target.value ? +e.target.value : undefined }))}
                  placeholder="ex: 12000"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Service */}
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>SERVICE</label>
                <select value={offerForm.service ?? "cartes-cadeaux"} onChange={e => setOfferForm(p => ({ ...p, service: e.target.value }))}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
                  {SERVICES_LIST.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              {/* Badge */}
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>BADGE (optionnel)</label>
                <input value={offerForm.badge ?? ""} onChange={e => setOfferForm(p => ({ ...p, badge: e.target.value || undefined }))}
                  placeholder="ex: 🔥 Limité, ⚡ Flash, 🎁 Nouveau"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Expiration */}
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>DATE D&apos;EXPIRATION (optionnel)</label>
                <input type="datetime-local" value={offerForm.expires_at ?? ""} onChange={e => setOfferForm(p => ({ ...p, expires_at: e.target.value || undefined }))}
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* WhatsApp prefill */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1" style={{ color: "var(--text-muted)" }}>MESSAGE WHATSAPP PRÉ-REMPLI (optionnel)</label>
                <input value={offerForm.wa_prefill ?? ""} onChange={e => setOfferForm(p => ({ ...p, wa_prefill: e.target.value || undefined }))}
                  placeholder="ex: Bonjour, je veux commander la PSN 20€ promo à 12 000 FCFA"
                  className="w-full px-4 py-2.5 rounded-xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }} />
              </div>
              {/* Active toggle */}
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={offerForm.active ?? true} onChange={e => setOfferForm(p => ({ ...p, active: e.target.checked }))}
                  className="w-4 h-4 accent-amber-400" />
                <label className="text-sm" style={{ color: "var(--text-secondary)" }}>Offre active (visible sur le site)</label>
              </div>
              {/* Submit */}
              <div className="sm:col-span-2 flex items-center gap-3">
                <button type="submit" disabled={offerLoading}
                  className="px-8 py-3 rounded-full font-black text-black text-sm transition-opacity hover:opacity-85 disabled:opacity-50"
                  style={{ background: "var(--gold)" }}>
                  {offerLoading ? "Création..." : "➕ Créer l'offre"}
                </button>
                {offerMsg && <p className="text-sm font-bold" style={{ color: offerMsg.startsWith("✅") ? "#10B981" : "#EF4444" }}>{offerMsg}</p>}
              </div>
            </form>
          </div>

          {/* Liste offres existantes */}
          <div>
            <p className="font-bold text-white mb-3">Offres existantes ({offers.length})</p>
            {offers.length === 0 ? (
              <p className="text-sm text-center py-8 rounded-2xl" style={{ background: "var(--bg-card)", color: "var(--text-muted)" }}>
                Aucune offre créée pour l&apos;instant
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {offers.map(o => (
                  <div key={o.id} className="flex items-center gap-3 p-4 rounded-2xl"
                    style={{ background: "var(--bg-card)", border: `1px solid ${o.active ? "var(--border)" : "#EF444422"}`, opacity: o.active ? 1 : 0.6 }}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {o.badge && <span className="text-xs px-2 py-0.5 rounded-full font-bold" style={{ background: "var(--gold)", color: "#0A0A0A" }}>{o.badge}</span>}
                        <p className="font-black text-white text-sm truncate">{o.title}</p>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {o.promo_price ? (
                          <>
                            <span className="text-sm font-black" style={{ color: "var(--gold)" }}>{o.promo_price.toLocaleString("fr-FR")} F</span>
                            <span className="text-xs line-through" style={{ color: "var(--text-muted)" }}>{o.price.toLocaleString("fr-FR")} F</span>
                          </>
                        ) : (
                          <span className="text-sm font-black" style={{ color: "var(--gold)" }}>{o.price.toLocaleString("fr-FR")} F</span>
                        )}
                        <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>{o.service}</span>
                      </div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={() => toggleOffer(o.id, !o.active)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-75"
                        style={{ background: o.active ? "#EF444420" : "#10B98120", color: o.active ? "#EF4444" : "#10B981" }}>
                        {o.active ? "Désactiver" : "Activer"}
                      </button>
                      <button onClick={() => deleteOffer(o.id)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-75"
                        style={{ background: "#EF444420", color: "#EF4444" }}>
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Idées supplémentaires */}
          <div className="rounded-2xl p-5" style={{ background: "#FFFBEB22", border: "1px solid #FDE68A44" }}>
            <p className="font-black mb-3" style={{ color: "var(--gold)" }}>💡 Idées pour enrichir l&apos;admin</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
              {[
                "📧 Campagne email promotionnelle aux clients passés",
                "📱 Notification WhatsApp broadcast pour les promos",
                "🏆 Système de fidélité — points par commande",
                "📊 Rapport PDF mensuel des commandes",
                "🔔 Alerte stock bas sur les services",
                "🌍 Gestion des taux de change en temps réel",
                "💬 Réponses automatiques WhatsApp (bot FAQ)",
                "🎁 Codes promo avec réduction (% ou FCFA fixe)",
              ].map(idea => (
                <div key={idea} className="flex items-start gap-2 p-2 rounded-xl" style={{ background: "var(--bg-elevated)" }}>
                  <span>{idea}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "analytics" && (
        <div className="flex flex-col gap-4">
          {/* Vercel Analytics */}
          <div className="rounded-2xl p-5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="font-black text-white mb-1">📊 Vercel Analytics</p>
            {!analytics ? (
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>Chargement...</p>
            ) : !analytics.configured ? (
              <div>
                <p className="text-sm mb-3" style={{ color: "var(--text-secondary)" }}>
                  Ajoute <code className="px-1 rounded text-xs" style={{ background: "var(--bg-elevated)", color: "var(--gold)" }}>VERCEL_API_TOKEN</code> dans les variables Vercel pour voir les stats ici.
                </p>
                <a href="https://vercel.com/chreol-empire/chreolempire-web/analytics"
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold text-white transition-opacity hover:opacity-85"
                  style={{ background: "#000" }}>
                  ▲ Ouvrir Vercel Analytics
                </a>
              </div>
            ) : (
              <div>
                <p className="text-sm mb-3" style={{ color: "#10B981" }}>✅ Connecté — 30 derniers jours</p>
                <a href="https://vercel.com/chreol-empire/chreolempire-web/analytics"
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold text-white transition-opacity hover:opacity-85"
                  style={{ background: "#000" }}>
                  ▲ Ouvrir le tableau de bord complet
                </a>
              </div>
            )}
          </div>

          {/* External tools */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a href="https://search.google.com/search-console"
              target="_blank" rel="noopener noreferrer"
              className="rounded-2xl p-5 transition-all hover:-translate-y-0.5"
              style={{ background: "var(--bg-card)", border: "1px solid #EA433530" }}>
              <p className="text-xl mb-2">🔍</p>
              <p className="font-black text-white text-sm">Google Search Console</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                Mots-clés, impressions, clics, position moyenne
              </p>
            </a>

            <a href={`https://vercel.com/chreol-empire/chreolempire-web/analytics`}
              target="_blank" rel="noopener noreferrer"
              className="rounded-2xl p-5 transition-all hover:-translate-y-0.5"
              style={{ background: "var(--bg-card)", border: "1px solid #00000030" }}>
              <p className="text-xl mb-2">▲</p>
              <p className="font-black text-white text-sm">Vercel Analytics (complet)</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                Pageviews, visiteurs uniques, événements, conversions
              </p>
            </a>

            <a href="https://analytics.google.com"
              target="_blank" rel="noopener noreferrer"
              className="rounded-2xl p-5 transition-all hover:-translate-y-0.5"
              style={{ background: "var(--bg-card)", border: "1px solid #34A85330" }}>
              <p className="text-xl mb-2">📈</p>
              <p className="font-black text-white text-sm">Google Analytics</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                Comportement utilisateurs, entonnoirs, sessions
              </p>
            </a>

            <a href="https://merchants.google.com"
              target="_blank" rel="noopener noreferrer"
              className="rounded-2xl p-5 transition-all hover:-translate-y-0.5"
              style={{ background: "var(--bg-card)", border: "1px solid #4285F430" }}>
              <p className="text-xl mb-2">🛍️</p>
              <p className="font-black text-white text-sm">Google Merchant Center</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                Performance des produits dans Google Shopping
              </p>
            </a>
          </div>

          {/* Note keywords */}
          <div className="rounded-2xl p-4" style={{ background: "#FFFBEB22", border: "1px solid #FDE68A44" }}>
            <p className="text-sm font-bold mb-1" style={{ color: "var(--gold)" }}>💡 Mots-clés recherchés</p>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Les mots-clés tapés dans Google avant d&apos;arriver sur le site sont dans <strong>Google Search Console → Résultats de recherche → Requêtes</strong>.
              Les termes de recherche dans la barre du site nécessitent un tracking manuel (non encore implémenté).
            </p>
          </div>
        </div>
      )}
      {detail && (
        <OrderDetailsModal
          key={detail.id}
          order={detail}
          onClose={() => setDetail(null)}
              onUpdated={next => {
                const details = next.details as Order["details"];
                const status = next.status as Order["status"];
                setOrders(prev => prev.map(o => o.id === next.id ? { ...o, status, payment_status: next.payment_status, details } : o));
                setDetail(current => current && current.id === next.id ? { ...current, status, payment_status: next.payment_status, details } : current);
              }}
        />
      )}
    </AdminShell>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070707]" />}>
      <AdminDashboard />
    </Suspense>
  );
}
