"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import { readAmount } from "@/lib/orderMargin";
import { SERVICE_LABEL, SERVICES, isPayoutService, orderServiceKey } from "@/lib/orderService";
import { workflowOf } from "@/lib/orderWorkflow";

interface FinanceOrder {
  id: string;
  summary?: string;
  total: number;
  client_name?: string;
  status: string;
  payment_status?: string | null;
  created_at?: string;
  cost?: number | null;
  profit?: number | null;
  details?: { service?: string; sourceUrl?: string; flow?: string | null; is_payout_service?: boolean; cost?: unknown; profit?: unknown } | null;
}

function money(value: number): string {
  return `${Math.round(value).toLocaleString("fr-FR")} F`;
}

function paymentRecorded(order: FinanceOrder): boolean {
  const payment = (order.payment_status ?? "").trim().toLowerCase();
  return payment === "paid" || payment === "payee" || payment === "payée" || payment === "auto";
}

function countsAsPaid(order: FinanceOrder): boolean {
  const flow = workflowOf(order.status, order.payment_status);
  if (flow === "CANCELLED" || flow === "PENDING") return paymentRecorded(order);
  return flow === "PAID" || flow === "DELIVERED" || paymentRecorded(order);
}

function amountOf(order: FinanceOrder, field: "cost" | "profit"): number | null {
  const column = readAmount(order[field]);
  if (column !== null) return column;
  return readAmount(order.details?.[field]);
}

export default function AdminFinancesPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<FinanceOrder[]>([]);
  const [service, setService] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/orders?status=all&limit=500")
      .then(async response => {
        if (response.status === 401) {
          router.push("/admin/login");
          return [];
        }
        if (!response.ok) throw new Error("Chargement impossible");
        const data = await response.json();
        return Array.isArray(data) ? data as FinanceOrder[] : [];
      })
      .then(setOrders)
      .catch(() => setError("Les finances n'ont pas pu être chargées."))
      .finally(() => setLoading(false));
  }, [router]);

  const visible = orders.filter(order => service === "all" || orderServiceKey(order) === service);
  const paidOrders = visible.filter(countsAsPaid);
  const revenue = paidOrders.reduce((sum, order) => sum + (isPayoutService(order) ? 0 : (Number(order.total) || 0)), 0);
  const cost = paidOrders.reduce((sum, order) => sum + (amountOf(order, "cost") ?? 0), 0);
  const profit = paidOrders.reduce((sum, order) => sum + (amountOf(order, "profit") ?? 0), 0);

  return (
    <AdminShell>
      <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Finances</h1>
      <p className="mt-1 max-w-2xl text-pretty text-sm text-white/60">
        Le chiffre d&apos;affaires additionne les encaissements payés ou livrés. Coupons, PayPal vente et Crypto vente n&apos;entrent pas dans cette caisse : ce sont des versements au client.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Chiffre d'affaires", value: money(revenue) },
          { label: "Coût total", value: money(cost) },
          { label: "Bénéfice total", value: money(profit) },
          { label: "Transactions", value: String(paidOrders.length) },
        ].map(card => (
          <div key={card.label} className="rounded-2xl bg-[#111111] p-4" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.28)" }}>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">{card.label}</p>
            <p className="mt-2 text-2xl font-black tabular-nums text-[var(--gold)]">{card.value}</p>
          </div>
        ))}
      </div>

      <label className="mt-6 block text-xs font-bold text-white/50" htmlFor="finance-service">
        Service
        <select
          id="finance-service"
          value={service}
          onChange={event => setService(event.target.value)}
          className="mt-2 min-h-11 w-full max-w-xs rounded-xl bg-[#111111] px-3 text-sm text-white outline-none"
          style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
        >
          <option value="all">Tous les services</option>
          {SERVICES.map(key => <option key={key} value={key}>{SERVICE_LABEL[key]}</option>)}
        </select>
      </label>

      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {loading ? <p className="mt-8 text-sm text-white/50">Chargement...</p> : (
        <div className="mt-4 overflow-x-auto rounded-2xl bg-[#111111]" style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-[0.12em] text-white/40">
                <th className="px-4 py-3 font-bold">Commande</th>
                <th className="px-4 py-3 font-bold">Date</th>
                <th className="px-4 py-3 font-bold">Client</th>
                <th className="px-4 py-3 font-bold">Service</th>
                <th className="px-4 py-3 font-bold">Montant payé</th>
                <th className="px-4 py-3 font-bold">Coût réel</th>
                <th className="px-4 py-3 font-bold">Bénéfice</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-white/45">Aucune commande</td></tr>
              ) : visible.map(order => {
                const realCost = amountOf(order, "cost");
                const gain = amountOf(order, "profit");
                const date = order.created_at ? new Date(order.created_at).toLocaleDateString("fr-FR") : "—";
                return (
                  <tr key={order.id} style={{ boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.06)" }}>
                    <td className="px-4 py-3 font-bold tabular-nums">#{order.id.slice(-8).toUpperCase()}</td>
                    <td className="px-4 py-3 text-white/70">{date}</td>
                    <td className="px-4 py-3">{order.client_name || "—"}</td>
                    <td className="px-4 py-3">{SERVICE_LABEL[orderServiceKey(order)]}</td>
                    <td className="px-4 py-3 tabular-nums">{money(Number(order.total) || 0)}</td>
                    <td className="px-4 py-3 tabular-nums text-white/70">{realCost === null ? "—" : money(realCost)}</td>
                    <td className="px-4 py-3 font-bold tabular-nums" style={{ color: (gain ?? 0) < 0 ? "#F87171" : "var(--gold)" }}>
                      {gain === null ? "—" : money(gain)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
