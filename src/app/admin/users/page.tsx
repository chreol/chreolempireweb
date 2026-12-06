"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
  confirmed_at: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const fetchUsers = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/users");
      const data = await res.json();
      if (!res.ok) { setError(data?.error || "Erreur chargement utilisateurs"); setUsers([]); return; }
      setUsers(Array.isArray(data?.users) ? (data.users as AdminUser[]) : []);
      setTotal(typeof data?.total === "number" ? data.total : null);
    } catch {
      setError("Erreur chargement utilisateurs");
      setUsers([]);
    }
    setLoading(false);
  };

  useEffect(() => { fetchUsers(); }, []);

  async function deleteUser(id: string, email: string) {
    if (!confirm(`Supprimer l'utilisateur ${email} ?`)) return;
    const res = await fetch("/api/admin/users/delete", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setUsers(prev => prev.filter(u => u.id !== id));
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data?.error || "Erreur suppression");
    }
  }

  const visible = users.filter(user => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return user.email.toLowerCase().includes(q) || (user.name || "").toLowerCase().includes(q);
  });

  return (
    <AdminShell subscriberCount={total}>
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-balance text-2xl font-black tracking-tight sm:text-3xl">Inscrits</h1>
          <p className="mt-1 text-pretty text-sm text-white/60">
            Comptes créés sur la boutique. {total !== null ? `${total} au total.` : ""} La suppression retire le compte, pas son numéro d&apos;inscrit.
          </p>
        </div>
        <div className="flex gap-2">
        <Link href="/admin" className="inline-flex min-h-11 items-center rounded-full px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96]" style={{ background: "var(--gold)" }}>Retour</Link>
        <button onClick={fetchUsers} className="min-h-11 rounded-xl px-4 text-xs font-bold text-white/80 transition-transform duration-150 ease-out active:scale-[0.96]"
          style={{ background: "#161616", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
          Actualiser
        </button>
        </div>
        </div>
      <input
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder="Nom ou email"
        className="min-h-11 w-full rounded-xl px-4 text-sm text-white outline-none"
        style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
      />

      {error && <p className="text-xs" style={{ color: "#EF4444" }}>{error}</p>}

      {loading ? (
        <div className="text-center py-16" style={{ color: "var(--text-muted)" }}>Chargement...</div>
      ) : visible.length === 0 ? (
        <div className="text-center py-16 rounded-2xl" style={{ background: "var(--bg-card)", color: "var(--text-muted)" }}>
          Aucun utilisateur trouvé
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map(u => (
            <div key={u.id} className="rounded-2xl p-4 flex items-center gap-3"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <div className="w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0"
                style={{ background: "var(--gold)", color: "var(--bg-primary)" }}>
                {(u.name || u.email).charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-black text-white text-sm truncate">{u.name || "—"}</p>
                <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{u.email}</p>
                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>Inscrit le {u.created_at ? new Date(u.created_at).toLocaleDateString("fr-FR") : "—"}</p>
              </div>
              <button
                type="button"
                onClick={() => deleteUser(u.id, u.email)}
                className="shrink-0 text-xs px-3 py-2 rounded-full font-bold active:scale-[0.96]"
                style={{ background: "#DC262622", color: "#EF4444", border: "1px solid #EF444455" }}
              >
                🗑️ Supprimer
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
    </AdminShell>
  );
}
