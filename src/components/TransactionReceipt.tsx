"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { PresentedTransaction, ReceiptRow } from "@/lib/transactionPresenter";

function ReceiptRowList({
  rows,
  compact = false,
}: {
  rows: ReceiptRow[];
  compact?: boolean;
}) {
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  return (
    <ul className={compact ? "mt-2 flex flex-col gap-1.5" : "mt-3 flex flex-col gap-2"}>
      {rows.map((row, i) => {
        const canToggle = Boolean(row.sensitive && row.rawValue && row.rawValue !== row.value);
        const isShown = Boolean(revealed[i]);
        const displayedValue = canToggle && isShown ? row.rawValue : row.value;

        return (
          <li
            key={`${row.label}-${i}`}
            className={`flex items-center justify-between gap-3 ${compact ? "text-xs" : "text-sm"}`}
          >
            <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
            <span className="flex items-center justify-end gap-2">
              <span
                className={`text-right font-bold break-words ${row.sensitive ? "font-mono" : ""}`}
                style={{
                  color: row.highlight ? "var(--gold)" : "#FFFFFF",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {displayedValue}
              </span>
              {canToggle && (
                <button
                  type="button"
                  onClick={() => setRevealed((prev) => ({ ...prev, [i]: !prev[i] }))}
                  aria-label={isShown ? `Masquer ${row.label.toLowerCase()}` : `Afficher ${row.label.toLowerCase()} en entier`}
                  title={isShown ? "Masquer" : "Afficher le numéro complet"}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/75 transition-colors hover:border-[var(--gold)]/50 hover:text-[var(--gold)] active:scale-[0.96]"
                >
                  {isShown ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function TransactionReceipt({
  presented,
  compact = false,
}: {
  presented: PresentedTransaction;
  compact?: boolean;
}) {
  const { serviceRows, paymentRows } = presented;

  return (
    <div className={compact ? "mt-3 flex flex-col gap-3" : "mt-5 flex flex-col gap-4"}>
      <section
        className={compact ? "rounded-xl border border-white/10 bg-black/30 p-3" : "rounded-2xl border border-white/10 bg-[#111111] p-4"}
      >
        <p
          className={`${compact ? "text-[10px]" : "text-xs"} font-black uppercase tracking-wider`}
          style={{ color: "var(--text-muted)" }}
        >
          Détails du service
        </p>
        {serviceRows.length > 0 ? (
          <ReceiptRowList rows={serviceRows} compact={compact} />
        ) : (
          <p className={`${compact ? "mt-2 text-xs" : "mt-3 text-sm"} text-white/60`}>
            Aucun détail de service disponible.
          </p>
        )}
      </section>

      {paymentRows.length > 0 && (
        <section
          className={compact ? "rounded-xl border border-white/10 bg-black/30 p-3" : "rounded-2xl border border-white/10 bg-[#111111] p-4"}
        >
          <p
            className={`${compact ? "text-[10px]" : "text-xs"} font-black uppercase tracking-wider`}
            style={{ color: "var(--text-muted)" }}
          >
            Paiement
          </p>
          <ReceiptRowList rows={paymentRows} compact={compact} />
        </section>
      )}
    </div>
  );
}
