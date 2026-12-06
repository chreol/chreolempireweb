"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import PasswordField from "@/components/admin/PasswordField";

export default function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    setLoading(false);
    if (res.ok) router.push("/admin");
    else setError("Mot de passe incorrect");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#070707] px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <p className="text-balance text-3xl font-black tracking-tight">
            <span style={{ color: "var(--gold)" }}>Chreol</span> Empire
          </p>
          <p className="mt-2 text-pretty text-sm text-white/55">Accès réservé à la gestion de la boutique.</p>
        </div>

        <form onSubmit={handleLogin} className="flex flex-col gap-4">
          <div className="rounded-3xl bg-[#111111] p-6" style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.28), 0 24px 50px rgba(0,0,0,0.35)" }}>
            <label className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-white/45" htmlFor="admin-password">
              Mot de passe
            </label>
            <PasswordField
              id="admin-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Mot de passe administrateur"
              className="min-h-11 w-full rounded-2xl px-4 text-sm text-white outline-none"
              style={{ background: "#0A0A0A", boxShadow: error ? "0 0 0 1px #EF4444" : "0 0 0 1px rgba(255,255,255,0.08)" }}
              autoFocus
              autoComplete="current-password"
            />
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={loading || !password}
            className="min-h-11 w-full rounded-2xl text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
            style={{ background: "var(--gold)" }}
          >
            {loading ? "Connexion..." : "Entrer dans la gestion"}
          </button>
        </form>
      </div>
    </div>
  );
}
