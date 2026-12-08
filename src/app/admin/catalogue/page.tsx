"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AdminShell from "@/components/admin/AdminShell";
import { CATALOG_SERVICES, catalogServiceLabel, type CatalogItem } from "@/lib/catalog";

export default function AdminCataloguePage() {
  const router = useRouter();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [serviceSlug, setServiceSlug] = useState<string>("pubg");
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [filterService, setFilterService] = useState<string>("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/catalogue", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Impossible de charger le catalogue Contabo");
      }
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setError("Erreur réseau lors du chargement du catalogue");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    setError("");
    const parsedPrice = Math.round(Number(price));
    if (!label.trim()) {
      setError("Saisissez le nom de l'offre (ex : 120 UC PUBG).");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError("Saisissez un prix valide en FCFA.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/catalogue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_slug: serviceSlug,
          label: label.trim(),
          price: parsedPrice,
          is_active: isActive,
        }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Insertion impossible sur Contabo");
        return;
      }
      if (data.item) {
        setItems((prev) => [data.item as CatalogItem, ...prev]);
      } else {
        await loadItems();
      }
      setLabel("");
      setPrice("");
      setIsActive(true);
      setMessage(`Offre « ${label.trim()} » enregistrée dans MySQL Contabo.`);
    } catch {
      setError("Erreur réseau lors de l'enregistrement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(item: CatalogItem) {
    setError("");
    setMessage("");
    try {
      const nextActive = !item.is_active;
      const res = await fetch("/api/admin/catalogue", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: nextActive }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Mise à jour impossible");
        return;
      }
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, is_active: nextActive } : row)),
      );
    } catch {
      setError("Erreur réseau lors de la mise à jour.");
    }
  }

  async function deactivateItem(item: CatalogItem) {
    if (!confirm(`Désactiver « ${item.label} » (${catalogServiceLabel(item.service_slug)}) ?`)) return;
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/catalogue", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) {
        setError("Désactivation impossible");
        return;
      }
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, is_active: false } : row)),
      );
      setMessage(`Offre « ${item.label} » désactivée.`);
    } catch {
      setError("Erreur réseau lors de la désactivation.");
    }
  }

  const visibleItems = filterService === "all"
    ? items
    : items.filter((item) => item.service_slug === filterService);

  return (
    <AdminShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Catalogue produits</h1>
          <p className="mt-1 max-w-xl text-pretty text-sm text-white/60">
            Ajoutez ou désactivez les offres dynamiques (PUBG UC, PSN, Robux, etc.) stockées dans la table MySQL <span className="font-mono text-white/80">catalog</span> sur Contabo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/services/cartes-cadeaux?tab=pubg"
            target="_blank"
            className="inline-flex min-h-11 items-center rounded-full px-4 text-xs font-bold text-white/80 transition-transform duration-150 ease-out active:scale-[0.96]"
            style={{ background: "#161616", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
          >
            Voir PUBG UC
          </Link>
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96]"
            style={{ background: "var(--gold)" }}
          >
            Retour
          </Link>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-2xl px-4 py-3 text-sm text-red-300" style={{ background: "rgba(239,68,68,0.1)", boxShadow: "0 0 0 1px rgba(239,68,68,0.3)" }}>
          {error}
        </p>
      )}
      {message && (
        <p className="mb-4 rounded-2xl px-4 py-3 text-sm font-bold text-emerald-300" style={{ background: "rgba(16,185,129,0.1)", boxShadow: "0 0 0 1px rgba(16,185,129,0.3)" }}>
          {message}
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        className="mb-8 grid gap-4 rounded-2xl p-5 sm:grid-cols-3"
        style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
      >
        <label className="text-xs font-bold text-white/50">
          SERVICE
          <select
            value={serviceSlug}
            onChange={(e) => setServiceSlug(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm font-normal text-white outline-none"
            style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
          >
            {CATALOG_SERVICES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.id})
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs font-bold text-white/50">
          NOM DE L&apos;OFFRE
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
            placeholder="ex : 120 UC PUBG"
            className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm font-normal text-white outline-none"
            style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
          />
        </label>

        <label className="text-xs font-bold text-white/50">
          PRIX (FCFA)
          <input
            type="number"
            min="0"
            step="1"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
            placeholder="ex : 5000"
            className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm font-normal text-white outline-none"
            style={{ background: "#0C0C0C", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
          />
        </label>

        <div className="flex items-center justify-between gap-4 sm:col-span-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-white/80">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
            Offre active (visible immédiatement sur le site)
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 rounded-full px-6 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
            style={{ background: "var(--gold)" }}
          >
            {submitting ? "Enregistrement…" : "Enregistrer sur Contabo"}
          </button>
        </div>
      </form>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-black text-white">
          Offres enregistrées ({visibleItems.length})
        </h2>
        <select
          value={filterService}
          onChange={(e) => setFilterService(e.target.value)}
          className="min-h-10 rounded-xl px-3 text-xs font-bold text-white outline-none"
          style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
        >
          <option value="all">Tous les services</option>
          {CATALOG_SERVICES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="py-16 text-center text-sm text-white/50">Chargement…</p>
      ) : visibleItems.length === 0 ? (
        <p className="rounded-2xl py-16 text-center text-sm text-white/50" style={{ background: "#111111" }}>
          Aucune offre dans la table MySQL <span className="font-mono">catalog</span>.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {visibleItems.map((item) => (
            <article
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
              style={{
                background: "#111111",
                boxShadow: "0 0 0 1px rgba(255,255,255,0.06)",
                opacity: item.is_active ? 1 : 0.6,
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase"
                    style={{ background: "rgba(201,168,76,0.16)", color: "var(--gold)" }}
                  >
                    {catalogServiceLabel(item.service_slug)}
                  </span>
                  <p className="text-sm font-black text-white">{item.label}</p>
                </div>
                <p className="mt-1 text-xs font-bold tabular-nums text-emerald-400">
                  {Number(item.price).toLocaleString("fr-FR")} FCFA
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleActive(item)}
                  className="min-h-10 rounded-xl px-3 text-xs font-bold transition-transform duration-150 ease-out active:scale-[0.96]"
                  style={{
                    background: item.is_active ? "rgba(16,185,129,0.14)" : "rgba(255,255,255,0.06)",
                    color: item.is_active ? "#6EE7B7" : "rgba(255,255,255,0.65)",
                  }}
                >
                  {item.is_active ? "Actif" : "Désactivé"}
                </button>
                {item.is_active && (
                  <button
                    type="button"
                    onClick={() => deactivateItem(item)}
                    className="min-h-10 rounded-xl px-3 text-xs font-bold text-red-300 transition-transform duration-150 ease-out active:scale-[0.96]"
                    style={{ background: "rgba(239,68,68,0.12)" }}
                  >
                    Désactiver
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
