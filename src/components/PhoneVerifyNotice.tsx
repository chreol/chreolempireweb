"use client";

import { normalizeOrderPhone } from "@/lib/cmPhone";

export default function PhoneVerifyNotice({
  currentPhone,
  accountPhone,
  authenticated,
  syncToProfile,
  onSyncToProfileChange,
  onSaveNow,
  saving = false,
  savedFeedback = false,
}: {
  currentPhone: string;
  accountPhone: string;
  authenticated: boolean;
  syncToProfile: boolean;
  onSyncToProfileChange: (checked: boolean) => void;
  onSaveNow?: () => void;
  saving?: boolean;
  savedFeedback?: boolean;
}) {
  const cleanCurrent = currentPhone.trim()
    ? (normalizeOrderPhone(currentPhone.trim()) ?? currentPhone.trim())
    : "";
  const cleanAccount = accountPhone.trim()
    ? (normalizeOrderPhone(accountPhone.trim()) ?? accountPhone.trim())
    : "";

  if (!cleanAccount && (!authenticated || !cleanCurrent)) return null;

  const isSame = Boolean(cleanAccount && cleanCurrent && cleanCurrent === cleanAccount);
  const isDifferent = Boolean(cleanCurrent && cleanCurrent !== cleanAccount);

  if (isSame) {
    return (
      <div
        className="mt-2 rounded-xl px-3 py-2 text-[11px] leading-relaxed"
        style={{ background: "rgba(34, 197, 94, 0.08)", border: "1px solid rgba(34, 197, 94, 0.25)", color: "var(--text-secondary)" }}
      >
        <span className="font-bold text-emerald-400">✓ Numéro pré-rempli ({cleanAccount}) :</span>{" "}
        vérifiez qu&apos;il s&apos;agit bien du bon numéro. Modifiez-le ci-dessus si besoin
        {authenticated ? " (la mise à jour sera aussi proposée sur votre profil)." : "."}
      </div>
    );
  }

  if (isDifferent && authenticated) {
    return (
      <div
        className="mt-2 rounded-xl px-3 py-2.5 text-[11px] flex flex-col gap-2"
        style={{ background: "rgba(201, 168, 76, 0.1)", border: "1px solid rgba(201, 168, 76, 0.35)", color: "var(--text-secondary)" }}
      >
        <div>
          <span className="font-bold" style={{ color: "var(--gold)" }}>
            Numéro différent de votre profil
          </span>
          {cleanAccount ? ` (actuel : ${cleanAccount})` : ""}.
        </div>
        <label className="flex items-start gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={syncToProfile}
            onChange={(e) => onSyncToProfileChange(e.target.checked)}
            className="mt-0.5 w-3.5 h-3.5 accent-amber-400 shrink-0"
          />
          <span>
            Mettre à jour aussi mon profil avec <strong className="text-white">{cleanCurrent}</strong>
          </span>
        </label>
        {onSaveNow && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onSaveNow}
              className="px-2.5 py-1 rounded-lg text-[11px] font-black text-black disabled:opacity-50"
              style={{ background: "var(--gold)" }}
            >
              {saving ? "Enregistrement..." : "Mettre à jour mon profil maintenant"}
            </button>
            {savedFeedback && (
              <span className="text-emerald-400 font-semibold">Profil mis à jour ✓</span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (cleanAccount) {
    return (
      <div
        className="mt-2 rounded-xl px-3 py-2 text-[11px]"
        style={{ background: "rgba(255, 255, 255, 0.04)", border: "1px solid var(--border)", color: "var(--text-muted)" }}
      >
        Numéro du profil : <strong className="text-white">{cleanAccount}</strong> — vérifiez ou modifiez ci-dessus.
      </div>
    );
  }

  return null;
}
