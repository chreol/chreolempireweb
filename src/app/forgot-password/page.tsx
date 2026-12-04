"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof data?.error === "string" ? data.error : "Envoi impossible.");
        return;
      }
      setDone(true);
    } catch {
      setError("Envoi impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="rounded-3xl border border-[var(--gold)]/30 bg-[#111111] p-6 sm:p-8">
        <h1 className="text-balance text-2xl font-black text-white">Mot de passe oublié</h1>
        <p className="mt-2 text-pretty text-sm text-white/70">
          Indiquez votre email. Nous vous envoyons un lien pour choisir un nouveau mot de passe.
        </p>

        {done ? (
          <p className="mt-6 text-sm text-[#4ADE80]">
            Si un compte existe pour cet email, le lien de réinitialisation a été envoyé.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6">
            <label className="mb-1.5 block text-xs font-bold text-white/70" htmlFor="forgot-email">Email</label>
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              placeholder="vous@email.com"
              className="mb-3 w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none"
            />
            {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-[var(--gold)] py-3 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
            >
              {busy ? "Envoi..." : "Envoyer le lien"}
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => router.push("/signin")}
          className="mt-4 w-full rounded-2xl border border-white/10 py-3 text-sm font-black text-white transition-transform duration-150 ease-out active:scale-[0.96]"
        >
          Retour à la connexion
        </button>
      </div>
    </div>
  );
}
