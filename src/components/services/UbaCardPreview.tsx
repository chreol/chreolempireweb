"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export type UbaActiveField = "card6" | "card4" | "clientId" | "fullName" | "amount" | null;

interface UbaCardPreviewProps {
  card6: string;
  card4: string;
  clientId: string;
  fullName: string;
  amount: string;
  activeField?: UbaActiveField;
}

function padDigits(raw: string, length: number, fallback: string): string {
  if (!raw) return fallback;
  return raw.padEnd(length, "•");
}

export default function UbaCardPreview({
  card6,
  card4,
  clientId,
  fullName,
  amount,
  activeField = null,
}: UbaCardPreviewProps) {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const clean6 = card6.replace(/\D/g, "").slice(0, 6);
  const clean4 = card4.replace(/\D/g, "").slice(0, 4);
  const cleanId = clientId.replace(/\D/g, "").slice(0, 10);
  const numAmt = parseInt(amount, 10) || 0;

  const group1 = clean6 ? padDigits(clean6.slice(0, 4), 4, "1234") : "1234";
  const group2 = clean6 ? `${padDigits(clean6.slice(4, 6), 2, "56")}••` : "56••";
  const group3 = "••••";
  const group4 = clean4 ? padDigits(clean4, 4, "7890") : "7890";

  const hasCard6 = clean6.length > 0;
  const hasCard4 = clean4.length > 0;
  const hasName = fullName.trim().length > 0;
  const hasId = cleanId.length > 0;

  return (
    <div
      className="rounded-3xl p-4 sm:p-5"
      style={{
        background: "var(--bg-card)",
        boxShadow: "0 0 0 1px rgba(255,255,255,0.08), 0 18px 40px rgba(0,0,0,0.4)",
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: "var(--gold)" }}>
          {isEn ? "UBA Card Preview" : "Aperçu carte UBA"}
        </span>
        <span className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
          {isEn ? "Live update" : "Mise à jour en direct"}
        </span>
      </div>

      {/* Carte Visa Prépayée UBA */}
      <div
        className="relative w-full aspect-[1.586/1] rounded-2xl p-4 sm:p-5 flex flex-col justify-between overflow-hidden select-none"
        style={{
          background: "linear-gradient(135deg, #E20B1D 0%, #BC0014 55%, #7C000D 100%)",
          boxShadow: "0 16px 34px rgba(188, 0, 20, 0.35), inset 0 1px 0 rgba(255,255,255,0.22)",
        }}
      >
        {/* Sheen & subtle curved wave */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 82% 16%, rgba(255,255,255,0.18) 0%, transparent 52%), radial-gradient(circle at 12% 92%, rgba(0,0,0,0.28) 0%, transparent 50%)",
          }}
        />

        {/* Top row: Prepaid + UBA logo */}
        <div className="relative z-10 flex items-start justify-between gap-3">
          <span className="text-xs sm:text-sm font-medium tracking-wide text-white/95">
            Prepaid
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-lg sm:text-xl font-black italic tracking-tight text-white leading-none">
              UBA
            </span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 3L14 10L8 21L4 3Z" fill="#FFFFFF" />
              <path d="M12 3L21 9L14 21L12 3Z" fill="#FFFFFF" fillOpacity="0.9" />
            </svg>
          </div>
        </div>

        {/* Middle row: EMV Chip + Contactless */}
        <div className="relative z-10 flex items-center justify-between">
          <div
            className="w-10 h-8 sm:w-11 sm:h-8 rounded-md relative overflow-hidden"
            style={{
              background: "linear-gradient(135deg, #E5C17B 0%, #C69C4B 55%, #9B7429 100%)",
              boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.22)",
            }}
          >
            <div className="absolute inset-x-0 top-1/2 h-px bg-black/25" />
            <div className="absolute inset-y-0 left-1/3 w-px bg-black/25" />
            <div className="absolute inset-y-0 right-1/3 w-px bg-black/25" />
          </div>

          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-white/90">
            <path d="M7.5 15.5C9 13.8 9 10.2 7.5 8.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <path d="M11 17.5C13.5 14.6 13.5 9.4 11 6.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <path d="M14.5 19.5C18 15.4 18 8.6 14.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        </div>

        {/* Card Number */}
        <div className="relative z-10 flex items-center justify-between gap-1 font-mono tabular-nums text-sm sm:text-base font-bold tracking-[0.12em] text-white">
          <span
            className={`rounded-md px-1 py-0.5 transition-colors duration-150 ${
              activeField === "card6" ? "bg-white/20 ring-1 ring-white/60" : ""
            } ${hasCard6 ? "text-white" : "text-white/55"}`}
          >
            {group1}
          </span>
          <span
            className={`rounded-md px-1 py-0.5 transition-colors duration-150 ${
              activeField === "card6" ? "bg-white/20 ring-1 ring-white/60" : ""
            } ${hasCard6 ? "text-white" : "text-white/55"}`}
          >
            {group2}
          </span>
          <span className="px-1 py-0.5 text-white/65">{group3}</span>
          <span
            className={`rounded-md px-1 py-0.5 transition-colors duration-150 ${
              activeField === "card4" ? "bg-white/20 ring-1 ring-white/60" : ""
            } ${hasCard4 ? "text-white" : "text-white/55"}`}
          >
            {group4}
          </span>
        </div>

        {/* Bottom row: Holder Name + Client ID + VISA */}
        <div className="relative z-10 flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div
              className={`mb-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase transition-colors duration-150 ${
                activeField === "clientId"
                  ? "bg-white/25 text-white ring-1 ring-white/60"
                  : "bg-black/25 text-white/80"
              }`}
            >
              <span>ID</span>
              <span className="font-mono tabular-nums">{hasId ? cleanId : "••••••••••"}</span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[9px] text-white/90 shrink-0" aria-hidden="true">◀</span>
              <p
                className={`truncate rounded px-1 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider transition-colors duration-150 ${
                  activeField === "fullName" ? "bg-white/20 ring-1 ring-white/60" : ""
                } ${hasName ? "text-white" : "text-white/60"}`}
              >
                {hasName ? fullName.trim() : "PRÉNOM NOM"}
              </p>
            </div>
          </div>

          <span className="shrink-0 text-lg sm:text-xl font-black italic tracking-tight text-white leading-none">
            VISA
          </span>
        </div>
      </div>

      {/* Footer info */}
      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span style={{ color: "var(--text-secondary)" }}>
          {isEn ? "Middle 6 digits stay masked" : "6 chiffres centraux toujours masqués"}
        </span>
        {numAmt > 0 && (
          <span
            className="rounded-full px-2.5 py-0.5 font-black tabular-nums transition-colors duration-150"
            style={{
              background: activeField === "amount" ? "var(--gold)" : "rgba(201,168,76,0.16)",
              color: activeField === "amount" ? "#0A0A0A" : "var(--gold)",
            }}
          >
            + {numAmt.toLocaleString("fr-FR")} F
          </span>
        )}
      </div>

      {/* Alert info-bubble */}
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
              {isEn ? "Verify with your UBA card" : "Vérifiez avec votre carte UBA"}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-100/85 text-pretty">
              {isEn
                ? "Compare this preview with your physical card to avoid mistakes:"
                : "Comparez cet aperçu avec votre carte physique pour éviter toute erreur :"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(isEn
                ? ["6 + 4 digits", "Client ID", "Cardholder name"]
                : ["6 + 4 chiffres", "Client ID", "Nom du titulaire"]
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
