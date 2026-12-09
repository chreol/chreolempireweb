"use client";

import type { PresentedTransaction, ReceiptRow } from "@/lib/transactionPresenter";

function ReceiptRowList({
  rows,
  compact = false,
}: {
  rows: ReceiptRow[];
  compact?: boolean;
}) {
  return (
    <ul className={compact ? "mt-2 flex flex-col gap-1.5" : "mt-3 flex flex-col gap-2"}>
      {rows.map((row, i) => (
        <li
          key={`${row.label}-${i}`}
          className={`flex items-start justify-between gap-3 ${compact ? "text-xs" : "text-sm"}`}
        >
          <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
          <span
            className="text-right font-bold break-words"
            style={{
              color: row.highlight ? "var(--gold)" : "#FFFFFF",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {row.value}
          </span>
        </li>
      ))}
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
