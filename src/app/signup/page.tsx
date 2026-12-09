"use client";

import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Eye, EyeOff, Lock } from "lucide-react";
import PhoneFields from "@/components/PhoneFields";
import { composePhone, phoneFieldError } from "@/lib/cmPhone";
import { saveClientInfo } from "@/lib/clientInfo";

export default function SignUpPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [dial, setDial] = useState("+237");
  const [localPhone, setLocalPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPhoneError("");
    const composedPhone = composePhone(dial, localPhone);
    if (!composedPhone) {
      setPhoneError(phoneFieldError(dial));
      return;
    }
    setBusy(true);
    const normalizedEmail = email.trim().toLowerCase();
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), email: normalizedEmail, phone: composedPhone, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data?.error || "Impossible de créer le compte.");
      setBusy(false);
      return;
    }
    saveClientInfo({
      name: name.trim(),
      email: normalizedEmail,
      phone: composedPhone,
      dialCode: dial,
    });
    if (data?.requiresConfirmation) {
      setNeedsConfirmation(true);
      setBusy(false);
      setDone(true);
      return;
    }
    const login = await signIn("credentials", { email: normalizedEmail, password, redirect: false, callbackUrl: "/compte" });
    if (login?.ok) {
      router.push("/compte");
      router.refresh();
      return;
    }
    setBusy(false);
    setDone(true);
  }

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-16">
      <div className="rounded-2xl p-6" style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}>
        <h1 className="text-2xl font-black text-white mb-2">{t("auth.signup.title") || "Créer mon compte"}</h1>
        <p className="text-sm mb-6" style={{ color: "var(--text-secondary)" }}>
          {t("auth.signup.subtitle") || "Rejoignez Chreol Empire pour suivre vos commandes."}
        </p>

        {done ? (
          <div>
            <p className="text-sm mb-6" style={{ color: "#4ADE80" }}>
              {needsConfirmation
                ? "Compte créé ! Un email de confirmation vous a été envoyé. Vérifiez votre boîte de réception (et vos spams) pour activer votre compte avant de vous connecter."
                : "Compte créé avec succès."}
            </p>
            <button
              type="button"
              onClick={() => router.push(needsConfirmation ? "/signin" : "/compte")}
              className="w-full py-3 rounded-xl text-sm font-black text-black active:scale-[0.97]"
              style={{ background: "var(--gold)" }}
            >
              {needsConfirmation ? "Aller à la connexion" : "Accéder à mon espace"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-secondary)" }}>Nom</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-4 py-3 rounded-xl text-sm text-white outline-none mb-3"
              style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
            />
            <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-secondary)" }}>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 rounded-xl text-sm text-white outline-none mb-3"
              style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
            />
            <div className="mb-3">
              <PhoneFields
                variant="checkout"
                dial={dial}
                local={localPhone}
                error={phoneError}
                onDial={(value) => { setDial(value); setPhoneError(""); }}
                onLocal={(value) => { setLocalPhone(value); setPhoneError(""); }}
              />
            </div>
            <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-secondary)" }}>Mot de passe</label>
            <div className="relative mb-3">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-white/45" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
                className="w-full px-4 py-3 pl-11 pr-11 rounded-xl text-sm text-white outline-none [&::-ms-clear]:hidden [&::-ms-reveal]:hidden"
                style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                aria-pressed={showPassword}
                className="absolute right-3 top-1/2 z-10 inline-flex -translate-y-1/2 cursor-pointer items-center justify-center p-1 text-gray-600 transition-colors duration-150 hover:text-black"
              >
                {showPassword ? <EyeOff className="size-4 cursor-pointer text-gray-600" aria-hidden="true" /> : <Eye className="size-4 cursor-pointer text-gray-600" aria-hidden="true" />}
              </button>
            </div>
            {error && <p className="text-xs mb-3" style={{ color: "#EF4444" }}>{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl text-sm font-black text-black disabled:opacity-50 active:scale-[0.97]"
              style={{ background: "var(--gold)" }}
            >
              {busy ? "Création..." : "Créer le compte"}
            </button>
          </form>
        )}

        {!done && (
          <button
            type="button"
            onClick={() => router.push("/signin")}
            className="mt-4 w-full py-3 rounded-xl text-sm font-black text-white active:scale-[0.97]"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
          >
            Déjà un compte ? Se connecter
          </button>
        )}
      </div>
    </div>
  );
}
