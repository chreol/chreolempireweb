"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import { cashMovement } from "@/lib/orderMargin";
import { SERVICE_LABEL, orderServiceKey } from "@/lib/orderService";
import { workflowOf } from "@/lib/orderWorkflow";

interface FinanceOrder {
  id: string;
  summary?: string;
  total: number;
  status: string;
  payment_status?: string | null;
  created_at?: string;
  cost?: number | null;
  profit?: number | null;
  payout?: number | null;
  details?: { service?: string; sourceUrl?: string; flow?: string | null; is_payout_service?: boolean; cost?: unknown; profit?: unknown; payout?: unknown } | null;
}

const TRACKED = ["crypto", "cartes-cadeaux", "uba", "coupons", "paypal"] as const;
const COLORS: Record<string, string> = {
  crypto: "#3DDC97",
  "cartes-cadeaux": "#C9A84C",
  uba: "#60A5FA",
  coupons: "#F59E0B",
  paypal: "#93C5FD",
  autre: "#A1A1AA",
};

type Period = "month" | "last" | "year";

function money(value: number): string {
  return `${Math.round(value).toLocaleString("fr-FR")} F`;
}

function inPeriod(value: string | undefined, period: Period): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  if (period === "year") return date.getFullYear() === now.getFullYear();
  if (period === "month") return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return date.getFullYear() === previous.getFullYear() && date.getMonth() === previous.getMonth();
}


function bucketKey(value: string | undefined, period: Period): string {
  const date = new Date(value ?? "");
  if (period === "year") return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function axisLabels(period: Period): string[] {
  const now = new Date();
  if (period === "year") {
    return Array.from({ length: now.getMonth() + 1 }, (_, index) => `${now.getFullYear()}-${String(index + 1).padStart(2, "0")}`);
  }
  const base = period === "month" ? now : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const last = period === "month" ? now.getDate() : days;
  return Array.from({ length: last }, (_, index) => (
    `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`
  ));
}

export default function RentabilitePage() {
  const router = useRouter();
  const [orders, setOrders] = useState<FinanceOrder[]>([]);
  const [period, setPeriod] = useState<Period>("month");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/orders?status=all&limit=1000")
      .then(async response => {
        if (response.status === 401) {
          router.push("/admin/login");
          return [];
        }
        if (!response.ok) throw new Error("load");
        const data = await response.json();
        return Array.isArray(data) ? data as FinanceOrder[] : [];
      })
      .then(setOrders)
      .catch(() => setError("La rentabilité n'a pas pu être chargée."))
      .finally(() => setLoading(false));
  }, [router]);

  const delivered = useMemo(
    () => orders.filter(order => workflowOf(order.status, order.payment_status) === "DELIVERED" && inPeriod(order.created_at, period)),
    [orders, period],
  );

  const rows = useMemo(() => {
    const keys = [...TRACKED];
    for (const order of delivered) {
      const key = orderServiceKey(order);
      if (!keys.includes(key as typeof TRACKED[number])) keys.push(key as typeof TRACKED[number]);
    }
    return keys.map(key => {
      const group = delivered.filter(order => orderServiceKey(order) === key);
      const lines = group.map(order => cashMovement(order));
      const totals = lines.reduce((sum, line) => ({
        cashIn: sum.cashIn + line.cashIn,
        payout: sum.payout + line.payout,
        profit: sum.profit + line.profit,
      }), { cashIn: 0, payout: 0, profit: 0 });
      const payoutCount = lines.filter(line => line.isPayout).length;
      const mode = lines.length === 0
        ? (key === "coupons" || key === "paypal" ? "out" : "in")
        : payoutCount === 0
          ? "in"
          : payoutCount === lines.length
            ? "out"
            : "mix";
      return { key, label: SERVICE_LABEL[key] ?? key, count: group.length, mode, ...totals };
    });
  }, [delivered]);

  const labels = axisLabels(period);
  const series = TRACKED.map(key => ({
    key,
    color: COLORS[key],
    points: labels.map(label => delivered
      .filter(order => orderServiceKey(order) === key && bucketKey(order.created_at, period) === label)
      .reduce((sum, order) => sum + cashMovement(order).profit, 0)),
  }));
  const peak = Math.max(1, ...series.flatMap(line => line.points.map(point => Math.abs(point))));
  const cashIn = rows.reduce((sum, row) => sum + row.cashIn, 0);
  const paidOut = rows.reduce((sum, row) => sum + row.payout, 0);
  const netCash = cashIn - paidOut;
  const netProfit = rows.reduce((sum, row) => sum + row.profit, 0);

  return (
    <AdminShell>
      <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Rentabilité</h1>
      <p className="mt-1 max-w-2xl text-pretty text-sm text-white/60">
        Seules les commandes livrées comptent. Coupons, PayPal vente et Crypto vente sortent de caisse : Livré veut dire client payé. Crypto achat, UBA, cartes cadeaux et factures restent des encaissements.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {([
          ["month", "Ce mois-ci"],
          ["last", "Mois dernier"],
          ["year", "Cette année"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setPeriod(key)}
            className="min-h-11 rounded-full px-4 text-xs font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
            style={{ background: period === key ? "var(--gold)" : "#161616", color: period === key ? "#0A0A0A" : "white" }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Total encaissé", value: money(cashIn), color: "#4ADE80" },
          { label: "Total décaissé", value: money(paidOut), color: "#F59E0B" },
          { label: "Trésorerie nette", value: money(netCash), color: netCash < 0 ? "#F87171" : "#4ADE80" },
          { label: "Bénéfice net", value: money(netProfit), color: netProfit < 0 ? "#F87171" : "#4ADE80" },
        ].map(card => (
          <div key={card.label} className="rounded-2xl bg-[#111111] p-4" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.28)" }}>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">{card.label}</p>
            <p className="mt-2 text-2xl font-black tabular-nums" style={{ color: card.color }}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl bg-[#111111] p-4" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.28)" }}>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
          {period === "year" ? "Bénéfice livré par mois" : "Bénéfice livré par jour"}
        </p>
        <svg viewBox="0 0 640 220" className="mt-3 h-56 w-full" role="img" aria-label="Évolution des bénéfices">
          <line x1="36" y1="16" x2="36" y2="180" stroke="rgba(255,255,255,0.15)" />
          <line x1="36" y1="180" x2="620" y2="180" stroke="rgba(255,255,255,0.15)" />
          {series.map(line => {
            const step = labels.length > 1 ? 560 / (labels.length - 1) : 0;
            const path = line.points.map((point, index) => {
              const x = 48 + index * step;
              const y = 180 - (point / peak) * 150;
              return `${index === 0 ? "M" : "L"}${x},${y}`;
            }).join(" ");
            return <path key={line.key} d={path} fill="none" stroke={line.color} strokeWidth="2.5" />;
          })}
        </svg>
        <div className="flex flex-wrap gap-3">
          {TRACKED.map(key => (
            <span key={key} className="inline-flex items-center gap-2 text-xs text-white/70">
              <span className="h-2 w-2 rounded-full" style={{ background: COLORS[key] }} />
              {SERVICE_LABEL[key]}
            </span>
          ))}
        </div>
      </div>

      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {loading ? <p className="mt-8 text-sm text-white/50">Chargement...</p> : (
        <div className="mt-4 overflow-x-auto rounded-2xl bg-[#111111]" style={{ boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-[0.12em] text-white/40">
                <th className="px-4 py-3 font-bold">Service</th>
                <th className="px-4 py-3 font-bold">Commandes</th>
                <th className="px-4 py-3 font-bold">Sens</th>
                <th className="px-4 py-3 font-bold">Encaissé</th>
                <th className="px-4 py-3 font-bold">Montant payout (dépense)</th>
                <th className="px-4 py-3 font-bold">Bénéfice net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.key} style={{ boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.06)" }}>
                  <td className="px-4 py-3 font-bold">{row.label}</td>
                  <td className="px-4 py-3 tabular-nums">{row.count}</td>
                  <td className="px-4 py-3 text-xs font-bold" style={{ color: row.mode === "in" ? "#4ADE80" : "#F59E0B" }}>
                    {row.mode === "out" ? "Décaissement" : row.mode === "mix" ? "Mixte" : "Encaissement"}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{row.mode === "out" ? "—" : money(row.cashIn)}</td>
                  <td className="px-4 py-3 tabular-nums text-white/70">{row.mode === "in" ? "—" : money(row.payout)}</td>
                  <td className="px-4 py-3 font-bold tabular-nums" style={{ color: row.profit < 0 ? "#F87171" : "#4ADE80" }}>{money(row.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-3 text-xs text-white/45">
            Un service de décaissement n&apos;a pas de chiffre d&apos;affaires : Livré signifie que le client a été payé, donc la caisse diminue du payout. La marge reste le bénéfice prévu à la revente. PayPal achat et Crypto achat sont des encaissements.
          </p>
        </div>
      )}
    </AdminShell>
  );
}
