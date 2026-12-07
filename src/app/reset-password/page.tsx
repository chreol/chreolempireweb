"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    const type = hash.get("type") || query.get("type");
    const token = hash.get("access_token") || query.get("access_token") || "";
    if (type === "recovery" && token) setAccessToken(token);
  }, []);

  async function handleForgot(e: React.FormEvent) {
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

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof data?.error === "string" ? data.error : "Réinitialisation impossible.");
        return;
      }
      setResetDone(true);
    } catch {
      setError("Réinitialisation impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="rounded-3xl border border-[var(--gold)]/30 bg-[#111111] p-6 sm:p-8">
        <h1 className="text-balance text-2xl font-black text-white">
          {accessToken ? "Nouveau mot de passe" : "Réinitialisation de mot de passe"}
        </h1>
        <p className="mt-2 text-pretty text-sm text-white/70">
          {accessToken
            ? "Choisissez un nouveau mot de passe pour votre compte."
            : "Indiquez votre email. Nous vous envoyons un lien pour choisir un nouveau mot de passe."}
        </p>

        {accessToken ? (
          resetDone ? (
            <div className="mt-6">
              <p className="text-sm text-[#4ADE80]">Mot de passe mis à jour. Vous pouvez vous connecter.</p>
              <button
                type="button"
                onClick={() => router.push("/signin")}
                className="mt-6 w-full rounded-2xl bg-[var(--gold)] py-3 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out active:scale-[0.96]"
              >
                Retour à la connexion
              </button>
            </div>
          ) : (
            <form onSubmit={handleReset} className="mt-6">
              <label className="mb-1.5 block text-xs font-bold text-white/70" htmlFor="new-password">Nouveau mot de passe</label>
              <input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="mb-3 w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none"
              />
              <label className="mb-1.5 block text-xs font-bold text-white/70" htmlFor="confirm-password">Confirmation</label>
              <input
                id="confirm-password"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                minLength={8}
                className="mb-3 w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none"
              />
              {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-2xl bg-[var(--gold)] py-3 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
              >
                {busy ? "Enregistrement..." : "Mettre à jour mon mot de passe"}
              </button>
            </form>
          )
        ) : done ? (
          <p className="mt-6 text-sm text-[#4ADE80]">
            Si un compte existe pour cet email, le lien de réinitialisation a été envoyé.
          </p>
        ) : (
          <form onSubmit={handleForgot} className="mt-6">
            <label className="mb-1.5 block text-xs font-bold text-white/70" htmlFor="reset-email">Email</label>
            <input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
