"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";

interface Client {
  key: string;
  name: string;
  email: string;
  phone: string;
  orders: number;
  doneOrders: number;
  totalSpent: number;
  points: number;
  tier: string;
  lastOrder: string | null;
}

const TIER: Record<string, { color: string; bg: string }> = {
  Or: { color: "#C9A84C", bg: "rgba(201,168,76,0.16)" },
  Argent: { color: "#D1D5DB", bg: "rgba(209,213,219,0.12)" },
  Bronze: { color: "#D97706", bg: "rgba(217,119,6,0.14)" },
};

export default function AdminClientsPage() {
  const router = useRouter();
  const [clients, setClients] = useState<Client[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/clients")
      .then(async (res) => {
        if (res.status === 401) { router.push("/admin/login"); return null; }
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        setClients(Array.isArray(data.clients) ? data.clients : []);
      })
      .finally(() => setLoading(false));
  }, [router]);

  const visible = clients.filter((client) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [client.name, client.email, client.phone, client.tier].join(" ").toLowerCase().includes(q);
  });

  return (
    <AdminShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Clients</h1>
          <p className="mt-1 text-pretty text-sm text-white/60">Classement par montant déjà encaissé. Cliquez un client pour le détail.</p>
        </div>
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96]"
          style={{ background: "var(--gold)" }}
        >
          Retour
        </Link>
      </div>

      {selected ? (
        <section className="rounded-2xl p-5" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(201,168,76,0.28), 0 18px 40px rgba(0,0,0,0.28)" }}>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="mb-4 inline-flex min-h-10 items-center text-sm font-bold text-[var(--gold)] transition-transform duration-150 ease-out active:scale-[0.96]"
          >
            ← Liste des clients
          </button>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-balance text-xl font-black">{selected.name}</h2>
              <p className="mt-1 text-sm text-white/60">{selected.email || "Email non renseigné"}</p>
              <p className="text-sm text-white/60">{selected.phone || "Téléphone non renseigné"}</p>
            </div>
            <span className="rounded-full px-3 py-1 text-xs font-black" style={{ color: (TIER[selected.tier] ?? TIER.Bronze).color, background: (TIER[selected.tier] ?? TIER.Bronze).bg }}>
              {selected.tier}
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Encaissé", `${selected.totalSpent.toLocaleString("fr-FR")} F`],
              ["Points", String(selected.points)],
              ["Commandes livrées", String(selected.doneOrders)],
              ["Commandes", String(selected.orders)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl p-3" style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}>
                <p className="text-lg font-black tabular-nums text-[var(--gold)]">{value}</p>
                <p className="mt-1 text-xs text-white/50">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-white/45">
            Dernière commande : {selected.lastOrder ? new Date(selected.lastOrder).toLocaleString("fr-FR") : "—"}
          </p>
          {selected.phone && (
            <a
              href={`https://wa.me/${selected.phone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black text-white transition-transform duration-150 ease-out active:scale-[0.96]"
              style={{ background: "#25D366" }}
            >
              WhatsApp
            </a>
          )}
        </section>
      ) : (
        <>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nom, email, téléphone"
            className="mb-4 min-h-11 w-full rounded-xl px-4 text-sm text-white outline-none"
            style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
          />
          {loading ? (
            <p className="py-16 text-center text-sm text-white/50">Chargement…</p>
          ) : visible.length === 0 ? (
            <p className="rounded-2xl py-16 text-center text-sm text-white/50" style={{ background: "#111111" }}>Aucun client</p>
          ) : (
            <div className="flex flex-col gap-2">
              {visible.map((client, index) => {
                const tier = TIER[client.tier] ?? TIER.Bronze;
                return (
                  <button
                    key={client.key}
                    type="button"
                    onClick={() => setSelected(client)}
                    className="flex min-h-16 items-center gap-3 rounded-2xl px-4 text-left transition-[transform,background-color] duration-150 ease-out active:scale-[0.96]"
                    style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}
                  >
                    <span className="w-6 text-center text-xs font-black tabular-nums text-white/35">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-black">{client.name}</span>
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-black" style={{ color: tier.color, background: tier.bg }}>{client.tier}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-white/45">{client.email || client.phone}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-sm font-black tabular-nums text-[var(--gold)]">{client.totalSpent.toLocaleString("fr-FR")} F</span>
                      <span className="text-xs text-white/40">{client.points} pts</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </AdminShell>
  );
}
