"use client";

import { useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { CONTACT } from "@/lib/services";
import OrderHistoryList, { useClientOrders } from "@/components/OrderHistoryList";
import PhoneFields from "@/components/PhoneFields";
import { composePhone, phoneFieldError, splitPhone } from "@/lib/cmPhone";
import { saveClientInfo } from "@/lib/clientInfo";

type Tab = "overview" | "orders" | "profile" | "support";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Vue d'ensemble" },
  { id: "orders", label: "Historique" },
  { id: "profile", label: "Mon Profil" },
  { id: "support", label: "Support" },
];

type Props = {
  name: string;
  email: string;
  phone?: string;
  createdAt: string | null;
};

function formatInscription(value: string | null): string {
  if (!value) return "Non disponible";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Non disponible";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}

function PasswordChange() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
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
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(typeof data.error === "string" ? data.error : "Modification impossible.");
        return;
      }
      setPassword("");
      setConfirm("");
      setMessage("Mot de passe mis à jour.");
    } catch {
      setError("Modification impossible. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 border-t border-white/10 pt-6">
      <h2 className="text-lg font-black text-white">Changer le mot de passe</h2>
      <label className="mt-4 block text-xs font-bold text-white/50" htmlFor="new-password">Nouveau mot de passe</label>
      <input
        id="new-password"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        minLength={8}
        required
        className="mt-1.5 w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none"
      />
      <label className="mt-3 block text-xs font-bold text-white/50" htmlFor="confirm-password">Confirmation</label>
      <input
        id="confirm-password"
        type="password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        minLength={8}
        required
        className="mt-1.5 w-full rounded-2xl border border-white/10 bg-black px-4 py-3 text-sm text-white outline-none"
      />
      {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      {message && <p className="mt-3 text-xs text-[#4ADE80]">{message}</p>}
      <button
        type="submit"
        disabled={busy}
        className="mt-4 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[var(--gold)] px-5 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96] disabled:opacity-50"
      >
        {busy ? "Enregistrement..." : "Enregistrer le mot de passe"}
      </button>
    </form>
  );
}

function PhoneEditor({ initialPhone, email, name }: { initialPhone: string; email: string; name: string }) {
  const { update } = useSession();
  const initialParts = splitPhone(initialPhone);
  const [dial, setDial] = useState(initialPhone ? initialParts.dial : "+237");
  const [local, setLocal] = useState(initialPhone ? initialParts.local : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    const composed = composePhone(dial, local);
    if (!composed) {
      setErr(phoneFieldError(dial));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: composed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(data?.error || "Mise à jour impossible.");
        return;
      }
      saveClientInfo({ name, email, phone: composed, dialCode: dial });
      await update({ phone: composed });
      setMsg("Numéro enregistré sur votre profil.");
    } catch {
      setErr("Erreur réseau, veuillez réessayer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-6 space-y-3 border-t border-white/10 pt-6">
      <h2 className="text-base font-black text-white">Téléphone / WhatsApp</h2>
      <PhoneFields
        variant="checkout"
        dial={dial}
        local={local}
        error={err}
        onDial={(v) => { setDial(v); setErr(""); setMsg(""); }}
        onLocal={(v) => { setLocal(v); setErr(""); setMsg(""); }}
      />
      {msg && <p className="text-xs font-semibold text-emerald-400">{msg}</p>}
      <button
        type="submit"
        disabled={busy}
        className="inline-flex min-h-10 items-center justify-center rounded-2xl bg-[var(--gold)] px-4 text-xs font-black text-black disabled:opacity-50"
      >
        {busy ? "Enregistrement..." : "Enregistrer le numéro"}
      </button>
    </form>
  );
}

export default function CompteDashboard({ name, email, phone = "", createdAt }: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const { orders } = useClientOrders();
  const spent = orders.filter((order) => order.status !== "cancelled").reduce((sum, order) => sum + order.amount, 0);
  const pending = orders.filter(
    (order) => order.status === "pending" || order.status === "processing" || order.status === "paid",
  ).length;
  const delivered = orders.filter((order) => order.status === "completed").length;
  const whatsapp = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}`;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:py-10">
      <nav className="lg:w-56 lg:shrink-0">
        <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="shrink-0 rounded-2xl px-4 py-3 text-left text-sm font-black transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] lg:w-full"
              style={{
                background: tab === item.id ? "var(--gold)" : "#111111",
                color: tab === item.id ? "#0A0A0A" : "#FFFFFF",
                boxShadow: "0 0 0 1px rgba(201,168,76,0.28)",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="min-w-0 flex-1">
        {tab === "overview" && (
          <section>
            <h1 className="text-balance text-3xl font-black text-white">Bienvenue, {name}</h1>
            <p className="mt-2 text-pretty text-sm text-white/60">Votre espace CHREOL EMPIRE.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                ["Total dépensé", `${spent.toLocaleString("fr-FR")} FCFA`],
                ["Commandes en cours", String(pending)],
                ["Commandes livrées", String(delivered)],
              ].map(([label, value]) => (
                <article key={label} className="rounded-3xl border border-[var(--gold)]/30 bg-[#111111] p-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-white/50">{label}</p>
                  <p className="mt-2 text-2xl font-black tabular-nums text-[var(--gold)]">{value}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "orders" && (
          <section>
            <h1 className="text-balance text-3xl font-black text-white">Historique</h1>
            <div className="mt-6">
              <OrderHistoryList embedded />
            </div>
          </section>
        )}

        {tab === "profile" && (
          <section className="rounded-3xl border border-[var(--gold)]/30 bg-[#111111] p-5 sm:p-6">
            <h1 className="text-balance text-3xl font-black text-white">Mon profil</h1>
            <dl className="mt-6 space-y-4 text-sm">
              <div>
                <dt className="text-white/50">Nom</dt>
                <dd className="mt-0.5 font-bold text-white">{name}</dd>
              </div>
              <div>
                <dt className="text-white/50">Email</dt>
                <dd className="mt-0.5 font-bold text-white">{email}</dd>
              </div>
              <div>
                <dt className="text-white/50">Téléphone</dt>
                <dd className="mt-0.5 font-bold tabular-nums text-white">{phone || "Non renseigné"}</dd>
              </div>
              <div>
                <dt className="text-white/50">Date d&apos;inscription</dt>
                <dd className="mt-0.5 font-bold tabular-nums text-white">{formatInscription(createdAt)}</dd>
              </div>
            </dl>
            <PhoneEditor initialPhone={phone} email={email} name={name} />
            <PasswordChange />
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/" })}
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-2xl bg-red-600 px-5 text-sm font-black text-white transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96]"
            >
              Se déconnecter
            </button>
          </section>
        )}

        {tab === "support" && (
          <section className="rounded-3xl border border-white/10 bg-[#111111] p-5 sm:p-6">
            <h1 className="text-balance text-3xl font-black text-white">Support</h1>
            <p className="mt-3 max-w-lg text-pretty text-sm text-white/70">
              Une question sur une commande ? L&apos;équipe répond sur WhatsApp, 7j/7.
            </p>
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#25D366] px-5 text-sm font-black text-white transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96]"
            >
              Contacter le support
            </a>
          </section>
        )}
      </div>
    </div>
  );
}
