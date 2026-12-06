"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";

interface GiftCode {
  id: number;
  product: string;
  label: string;
  code: string;
  created_at: string;
  source?: "gift" | "catalog";
  table?: string;
}

export default function AdminStockPage() {
  const router = useRouter();
  const [codes, setCodes] = useState<GiftCode[]>([]);
  const [configured, setConfigured] = useState(true);
  const [query, setQuery] = useState("");
  const [product, setProduct] = useState("iTunes");
  const [label, setLabel] = useState("");
  const [batch, setBatch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/stock?q=${encodeURIComponent(q)}`);
    if (res.status === 401) { router.push("/admin/login"); return; }
    const data = await res.json();
    setConfigured(data.configured !== false);
    setCodes(Array.isArray(data.codes) ? data.codes : []);
    if (data.error) setError(data.error);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(""); }, [load]);

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setError("");
    const res = await fetch("/api/admin/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product, label, codes: batch }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error || "Enregistrement impossible"); return; }
    setMessage(`${data.inserted} code(s) enregistré(s) dans Contabo`);
    setBatch("");
    load(query);
  }

  async function remove(row: GiftCode) {
    if (!confirm("Supprimer ce code de la base Contabo ?")) return;
    const res = await fetch("/api/admin/stock", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, source: row.source ?? "gift", table: row.table ?? "" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.deleted) { setError(data.error || "Suppression refusée"); return; }
    setCodes((prev) => prev.filter((item) => !(item.id === row.id && item.source === row.source && item.table === row.table)));
  }

  const groups = codes.reduce<Record<string, GiftCode[]>>((acc, row) => {
    const key = row.product || "Autre";
    acc[key] = acc[key] ? [...acc[key], row] : [row];
    return acc;
  }, {});
  const categories = Object.keys(groups).sort((a, b) => a.localeCompare(b, "fr"));

  return (
    <AdminShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Stock de codes</h1>
          <p className="mt-1 max-w-xl text-pretty text-sm text-white/60">Les codes envoyés ici sont écrits dans la base Contabo. Une suppression ici retire la même ligne de cette base.</p>
        </div>
        <Link href="/admin" className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96]" style={{ background: "var(--gold)" }}>
          Retour
        </Link>
      </div>

      {!configured && (
        <p className="mb-4 rounded-2xl px-4 py-3 text-sm text-amber-200" style={{ background: "rgba(201,168,76,0.12)", boxShadow: "0 0 0 1px rgba(201,168,76,0.35)" }}>
          Renseignez <span className="font-mono">CONTABO_DATABASE_URL</span> ou les champs <span className="font-mono">MYSQL_HOST</span>, <span className="font-mono">MYSQL_USERNAME</span>, <span className="font-mono">MYSQL_PASSWORD</span> et <span className="font-mono">MYSQL_DATABASE</span>.
        </p>
      )}
      {error && <p className="mb-4 text-sm text-red-300">{error}</p>}
      {message && <p className="mb-4 text-sm font-bold text-emerald-300">{message}</p>}

      <form onSubmit={upload} className="mb-6 grid gap-3 rounded-2xl p-5 sm:grid-cols-2" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
        <label className="text-xs font-bold text-white/50">
          PRODUIT
          <input value={product} onChange={(event) => setProduct(event.target.value)} required className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm font-normal text-white outline-none" style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }} />
        </label>
        <label className="text-xs font-bold text-white/50">
          LIBELLÉ
          <input value={label} onChange={(event) => setLabel(event.target.value)} required placeholder="50€ France" className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm font-normal text-white outline-none" style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }} />
        </label>
        <label className="text-xs font-bold text-white/50 sm:col-span-2">
          CODES, UN PAR LIGNE
          <textarea value={batch} onChange={(event) => setBatch(event.target.value)} required rows={5} className="mt-1 w-full rounded-xl px-4 py-3 font-mono text-sm font-normal text-white outline-none" style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }} />
        </label>
        <button type="submit" className="min-h-11 rounded-full px-6 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] sm:col-span-2 sm:justify-self-start" style={{ background: "var(--gold)" }}>
          Enregistrer dans Contabo
        </button>
      </form>

      <div className="mb-3 flex gap-2">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un code, un produit" className="min-h-11 flex-1 rounded-xl px-4 text-sm text-white outline-none" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }} />
        <button type="button" onClick={() => load(query)} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white transition-transform duration-150 ease-out active:scale-[0.96]" style={{ background: "#161616" }}>Chercher</button>
      </div>

      {loading ? (
        <p className="py-16 text-center text-sm text-white/50">Chargement…</p>
      ) : codes.length === 0 ? (
        <p className="rounded-2xl py-16 text-center text-sm text-white/50" style={{ background: "#111111" }}>Aucun code</p>
      ) : (
        <div className="flex flex-col gap-6">
          {categories.map((category) => (
            <section key={category}>
              <h2 className="mb-2 flex items-baseline gap-2 text-sm font-black tracking-tight">
                {category}
                <span className="text-xs font-bold text-white/45" style={{ fontVariantNumeric: "tabular-nums" }}>{groups[category].length}</span>
              </h2>
              <div className="flex flex-col gap-2">
                {groups[category].map((row) => (
                  <article key={`${row.source}-${row.table}-${row.id}`} className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black">{row.label || category}</p>
                      <p className="truncate font-mono text-xs text-[var(--gold)]">{row.code}</p>
                    </div>
                    <button type="button" onClick={() => remove(row)} className="min-h-10 shrink-0 rounded-xl px-3 text-xs font-bold text-red-300 transition-transform duration-150 ease-out active:scale-[0.96]" style={{ background: "rgba(239,68,68,0.12)" }}>
                      Supprimer
                    </button>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
