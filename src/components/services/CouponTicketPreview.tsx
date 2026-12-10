"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface CouponTicketPreviewProps {
  type: "pcs" | "transcash";
  amount: string;
  code: string;
  showCode: boolean;
  commissionPct?: number;
  rateFcfa?: number;
}

export default function CouponTicketPreview({
  type,
  amount,
  code,
  showCode,
  commissionPct = 0,
  rateFcfa = 0,
}: CouponTicketPreviewProps) {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const isPcs = type === "pcs";
  const numAmount = parseFloat(amount) || 0;
  const cleanCode = isPcs ? code.trim().toUpperCase() : code.replace(/\D/g, "");
  const requiredLength = isPcs ? 10 : 12;
  const isCodeComplete = cleanCode.length === requiredLength;

  const formattedTranscash = (digits: string) => {
    if (!digits) return "1753-6261-2512";
    return digits.replace(/(.{4})(?=.)/g, "$1-");
  };

  const displayCode = (() => {
    if (!cleanCode) {
      return isPcs ? "3FCEB0C8CE" : "1753-6261-2512";
    }
    if (!showCode) {
      return isPcs ? "••••••••••" : "••••-••••-••••";
    }
    return isPcs ? cleanCode : formattedTranscash(cleanCode);
  })();

  const displayAmount = numAmount > 0
    ? isPcs
      ? `${numAmount.toLocaleString("fr-FR")} €`
      : `${numAmount.toLocaleString("fr-FR")} EUR`
    : isPcs
      ? "150 €"
      : "50 EUR";

  const baseEurForNet = numAmount > 0 ? numAmount : 150;
  const netEur = baseEurForNet * (1 - commissionPct / 100);
  const netFcfa = rateFcfa > 0 ? Math.round(netEur * rateFcfa) : 0;

  return (
    <div
      className="rounded-3xl p-4 sm:p-5"
      style={{
        background: "var(--bg-card)",
        boxShadow: "0 0 0 1px rgba(255,255,255,0.08), 0 18px 40px rgba(0,0,0,0.4)",
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: "#25D366" }}>
          {isEn ? `${isPcs ? "PCS" : "Transcash"} ticket preview` : `Aperçu ticket ${isPcs ? "PCS" : "Transcash"}`}
        </span>
        <span className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
          {isEn ? "Input guide" : "Repère de saisie"}
        </span>
      </div>

      {/* Thermal receipt paper */}
      <div
        className="relative rounded-2xl px-4 py-5 text-[#141414] overflow-hidden"
        style={{
          background: "linear-gradient(180deg, #FAFAF7 0%, #F1EFE9 100%)",
          boxShadow: "0 10px 26px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(0,0,0,0.08)",
        }}
      >
        {/* Top brand header matching physical receipt */}
        <div className="text-center pb-3 border-b border-dashed border-black/25">
          {isPcs ? (
            <>
              <p className="text-2xl font-black tracking-[0.22em] text-[#111111]">PCS</p>
              <p className="text-[11px] font-semibold text-black/65 mt-0.5">
                Recharge pour Cartes PCS MasterCard
              </p>
            </>
          ) : (
            <>
              <p className="text-xl font-black italic tracking-tight text-[#111111]">
                transcash
              </p>
              <p className="text-[11px] font-semibold text-black/65 mt-0.5 uppercase tracking-wide">
                Recharge pour cartes Transcash
              </p>
            </>
          )}
        </div>

        {/* Coupon Value */}
        <div className="py-3.5 border-b border-dashed border-black/25 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-black/55">
                {isPcs ? "Crédit (Valeur)" : "Montant crédité"}
              </p>
              <p className="text-xs text-black/65">Valeur du coupon</p>
            </div>
            <span
              className={`rounded-xl px-3 py-1.5 text-base sm:text-lg font-black tabular-nums transition-colors duration-150 ${
                numAmount >= 20
                  ? "bg-[#1B5E20]/15 text-[#14532D] ring-1 ring-[#16A34A]/50"
                  : "bg-black/5 text-black/45"
              }`}
            >
              {displayAmount}
            </span>
          </div>

          {isPcs && commissionPct > 0 && (
            <div
              className={`rounded-xl px-3 py-2 flex items-center justify-between gap-3 transition-colors duration-150 ${
                numAmount >= 20
                  ? "bg-[#14532D]/10 ring-1 ring-[#16A34A]/35"
                  : "bg-black/[0.04] ring-1 ring-black/10"
              }`}
            >
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-black/70">
                  {isEn ? "Net value to calculate" : "Valeur nette à calculer"}
                </p>
                <p className="text-[11px] text-black/60">
                  {isEn ? `After ${commissionPct}% PCS fee` : `Après déduction de ${commissionPct}% PCS`}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className={`text-sm font-black ${numAmount >= 20 ? "text-[#14532D]" : "text-black/60"}`}>
                  {netEur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                </p>
                {netFcfa > 0 && (
                  <p className={`text-[11px] font-bold ${numAmount >= 20 ? "text-[#15803D]" : "text-black/45"}`}>
                    ≈ {netFcfa.toLocaleString("fr-FR")} FCFA
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Coupon Secret Code */}
        <div className="pt-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-black/65">
              {isPcs ? "Code secret (10 caractères)" : "Votre code (12 chiffres)"}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
                isCodeComplete
                  ? "bg-[#16A34A] text-white"
                  : "bg-black/10 text-black/70"
              }`}
            >
              {cleanCode.length}/{requiredLength}
            </span>
          </div>

          <div
            className={`rounded-xl px-3 py-3 text-center transition-colors duration-150 ${
              isCodeComplete
                ? "bg-[#DCFCE7] ring-2 ring-[#16A34A]"
                : "bg-[#FEF3C7] ring-2 ring-[#D97706]/70"
            }`}
          >
            <p
              className={`font-mono tabular-nums text-lg sm:text-xl font-black tracking-[0.1em] break-all ${
                cleanCode ? "text-[#111111]" : "text-black/35"
              }`}
            >
              {displayCode}
            </p>
          </div>
        </div>
      </div>

      {/* Alert info-bubble below ticket */}
      <div
        role="note"
        className="relative mt-4 rounded-2xl p-3.5"
        style={{
          background: "linear-gradient(135deg, rgba(245, 158, 11, 0.14) 0%, rgba(180, 83, 9, 0.06) 100%)",
          boxShadow: "0 0 0 1px rgba(245, 158, 11, 0.36), 0 10px 24px rgba(0, 0, 0, 0.25)",
        }}
      >
        <span
          aria-hidden="true"
          className="absolute -top-1.5 left-7 h-3 w-3 rotate-45"
          style={{
            background: "#2A1F0A",
            boxShadow: "-1px -1px 0 0 rgba(245, 158, 11, 0.36)",
          }}
        />
        <div className="flex items-start gap-3">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            style={{ background: "rgba(245, 158, 11, 0.2)", color: "#FBBF24" }}
          >
            <ShieldAlert size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black tracking-wide text-amber-300">
              {isEn ? `Check against your ${isPcs ? "PCS" : "Transcash"} ticket` : `Vérifiez avec votre ticket ${isPcs ? "PCS" : "Transcash"}`}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/85 text-pretty">
              {isEn
                ? "Verify these two fields on your paper receipt before sending:"
                : "Contrôlez ces deux lignes sur votre reçu papier avant d'envoyer :"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(isPcs
                ? (isEn ? ["Secret code (10 chars)", "Credit (€)"] : ["Code secret (10 car.)", "Crédit (€)"])
                : (isEn ? ["YOUR CODE (12 digits)", "Credited amount"] : ["VOTRE CODE (12 chiffres)", "Montant crédité"])
              ).map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-amber-200"
                  style={{ background: "rgba(245, 158, 11, 0.14)", boxShadow: "0 0 0 1px rgba(245, 158, 11, 0.24)" }}
                >
                  <CheckCircle2 size={10} className="text-amber-400 shrink-0" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
