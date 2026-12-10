"use client";

import { useEffect, useMemo, useState } from "react";
import Modal from "@/components/admin/Modal";
import { patchForWorkflow, workflowOf, type OrderWorkflow } from "@/lib/orderWorkflow";
import { paymentProcedureText } from "@/lib/services";
import { isPayoutService } from "@/lib/orderService";
import TransactionReceipt from "@/components/TransactionReceipt";
import { parseGiftCardItemValue, parseOrderItems, presentTransaction } from "@/lib/transactionPresenter";

export interface AdminOrderView {
  id: string;
  summary: string;
  total: number;
  payment_method: string;
  client_name: string;
  client_email: string;
  client_phone: string;
  status: string;
  payment_status?: string | null;
  created_at: string;
  cost?: number | null;
  profit?: number | null;
  payout?: number | null;
  proof_url?: string | null;
  details?: unknown;
}

const OPTIONS: { value: OrderWorkflow; label: string }[] = [
  { value: "PENDING", label: "En attente" },
  { value: "PROCESSING", label: "En cours de traitement" },
  { value: "PAID", label: "Payée" },
  { value: "DELIVERED", label: "Livrée" },
  { value: "CANCELLED", label: "Annulée" },
];

function asRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try { return asRecord(JSON.parse(value)); } catch { return {}; }
  }
  return typeof value === "object" ? value as Record<string, unknown> : {};
}

export default function OrderDetailsModal({
  order,
  onClose,
  onUpdated,
}: {
  order: AdminOrderView;
  onClose: () => void;
  onUpdated: (order: AdminOrderView) => void;
}) {
  const details = useMemo(() => asRecord(order.details), [order.details]);
  const items = useMemo(() => parseOrderItems(details.items), [details.items]);
  const sourceUrl = typeof details.sourceUrl === "string" ? details.sourceUrl : "";
  const isPayout = isPayoutService({
    summary: order.summary,
    details: {
      service: typeof details.service === "string" ? details.service : undefined,
      sourceUrl: typeof details.sourceUrl === "string" ? details.sourceUrl : undefined,
      flow: typeof details.flow === "string" ? details.flow : null,
      is_payout_service: typeof details.is_payout_service === "boolean" ? details.is_payout_service : undefined,
    },
  });
  const presented = useMemo(() => presentTransaction(order, "admin"), [order]);

  // Montant exact déposé par le client (service + frais opérateur).
  // Nouvelles commandes : details.depositAmount. Anciennes : total enregistré.
  const depositAmount = (() => {
    const stored = Number(details.depositAmount);
    if (Number.isFinite(stored) && stored > 0) return stored;
    return Number(order.total || 0);
  })();
  const operatorFeeInfo = (() => {
    const fee = Number(details.operatorFee);
    if (Number.isFinite(fee) && fee > 0) {
      const label = typeof details.operatorFeeLabel === "string" && details.operatorFeeLabel ? details.operatorFeeLabel : "frais opérateur";
      return { fee, label };
    }
    // Commandes antérieures : la commission stockée était déjà le frais opérateur.
    const commission = Number(details.commission);
    const label = typeof details.commissionLabel === "string" ? details.commissionLabel : "";
    if (Number.isFinite(commission) && commission > 0 && /retrait|orange money/i.test(label)) {
      return { fee: commission, label };
    }
    return null;
  })();
  // Pour un décaissement (payout) : le montant encaissé / à décaisser est le montant
  // réel du service. Les frais opérateurs (MTN 1,5 % / Orange 1 %) sont absorbés par la
  // boutique pour le compte du client : on les retire du total stocké pour afficher /
  // calculer le montant exact à verser au client.
  const payoutAmount = isPayout ? Math.max(0, depositAmount - (operatorFeeInfo ? operatorFeeInfo.fee : 0)) : depositAmount;
  const storedCost = order.cost ?? details.cost;
  const [cost, setCost] = useState(storedCost === undefined || storedCost === null ? "" : String(storedCost));
  const [note, setNote] = useState(typeof details.internalNote === "string" ? details.internalNote : "");
  const [cancelReason, setCancelReason] = useState(typeof details.cancelReason === "string" ? details.cancelReason : "");
  const [workflow, setWorkflow] = useState<OrderWorkflow>(workflowOf(order.status, order.payment_status));
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function notify(text: string, ok: boolean) {
    if (ok) setMessage(text);
    else setError(text);
    setToast({ text, ok });
  }

  async function changeStatus(next: OrderWorkflow) {
    setWorkflow(next);
    setBusy("status");
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          next === "CANCELLED"
            ? { id: order.id, workflow: "CANCELLED", ...(cancelReason.trim() ? { cancelReason: cancelReason.trim() } : {}) }
            : { id: order.id, workflow: next },
        ),
      });
      if (!res.ok) {
        setError("Statut non mis à jour.");
        setToast({ text: "Statut non mis à jour.", ok: false });
        setWorkflow(workflowOf(order.status, order.payment_status));
        return;
      }
      const patch = patchForWorkflow(next);
      const nextDetails = next === "CANCELLED" && cancelReason.trim()
        ? { ...details, cancelReason: cancelReason.trim() }
        : order.details;
      onUpdated({ ...order, status: patch.status, payment_status: patch.payment_status ?? order.payment_status, details: nextDetails });
      notify("Statut mis à jour.", true);
    } catch {
      setError("Statut non mis à jour.");
      setToast({ text: "Statut non mis à jour.", ok: false });
    } finally {
      setBusy("");
    }
  }

  async function saveCost() {
    const value = Number(cost);
    if (!Number.isFinite(value) || value < 0) {
      notify("Indiquez un coût réel en FCFA.", false);
      return;
    }
    setBusy("cost");
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, cost: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(typeof data?.error === "string" ? data.error : "Coût non enregistré.", false);
        return;
      }
      const profit = Math.round((payoutAmount - value) * 100) / 100;
      const nextDetails = { ...details, cost: value, profit };
      onUpdated({ ...order, cost: value, profit, details: nextDetails });
      notify("Coût réel enregistré. Le bénéfice a été recalculé.", true);
    } catch {
      notify("Coût non enregistré.", false);
    } finally {
      setBusy("");
    }
  }

  async function saveNote() {
    setBusy("note");
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, internalNote: note }),
      });
      if (!res.ok) {
        setError("Note non enregistrée.");
        setToast({ text: "Note non enregistrée.", ok: false });
        return;
      }
      const nextDetails = { ...details, internalNote: note };
      onUpdated({ ...order, details: nextDetails });
      notify("Note interne enregistrée.", true);
    } catch {
      setError("Note non enregistrée.");
      setToast({ text: "Note non enregistrée.", ok: false });
    } finally {
      setBusy("");
    }
  }

  async function sendInvoice() {
    setBusy("invoice");
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/admin/orders/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const text = typeof data.error === "string" ? data.error : "Envoi de la facture impossible.";
        setError(text);
        setToast({ text, ok: false });
        return;
      }
      notify("Facture envoyée au client.", true);
    } catch {
      setError("Envoi de la facture impossible.");
      setToast({ text: "Envoi de la facture impossible.", ok: false });
    } finally {
      setBusy("");
    }
  }

  const paymentDetails = asRecord(details.payment_details);
  const procedure = paymentProcedureText(Object.fromEntries(Object.entries(paymentDetails).map(([key, value]) => [key, String(value ?? "")])));
  const fee = Number(details.operatorFee ?? 0);
  const feeLabel = String(details.operatorFeeLabel ?? "");
  const feeTitle = /1[,.]5/.test(feeLabel) || String(order.payment_method).toUpperCase().includes("MTN")
    ? "Dont frais de retrait (1,5 %)"
    : feeLabel
      ? `Dont ${feeLabel}`
      : "Dont frais de retrait (1,5 %)";
  const proof = order.proof_url || (typeof details.payment_proof_url === "string" ? details.payment_proof_url : "");
  const dateLabel = order.created_at
    ? new Date(order.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <>
    <Modal title={`Commande : #${order.id.slice(-8).toUpperCase()}`} onClose={onClose}>
      {presented.actionRequired && (
        <div
          className="mb-3 rounded-xl px-4 py-3 text-sm font-black text-white"
          style={{ background: "rgba(37, 211, 102, 0.14)", border: "1.5px solid rgba(37, 211, 102, 0.55)" }}
        >
          {presented.actionRequired}
        </div>
      )}
      <div className="mb-3 rounded-xl px-4 py-3" style={{ background: "rgba(197,154,74,0.12)", border: "1px solid var(--gold)" }}>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            {isPayout ? "Montant à décaisser (à envoyer au client)" : "Montant à encaisser (Frais inclus)"}
          </span>
          <span className="text-2xl font-black tabular-nums" style={{ color: "var(--gold)" }}>{(isPayout ? payoutAmount : depositAmount).toLocaleString("fr-FR")} FCFA</span>
        </div>
        {!isPayout && operatorFeeInfo && (
          <p className="mt-1 text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
            Dont {operatorFeeInfo.label} : {operatorFeeInfo.fee.toLocaleString("fr-FR")} FCFA
          </p>
        )}
      </div>
      <dl className="flex flex-col gap-2 text-sm">
        {[
          ["ID interne", order.id],
          ["Nom", order.client_name || "—"],
          ["Email", order.client_email || "—"],
          ["Téléphone", order.client_phone || "—"],
          [presented.paymentLabelTitle, presented.operatorLabel || order.payment_method || "—"],
          ["Date", dateLabel],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt style={{ color: "var(--text-muted)" }}>{label}</dt>
            <dd className="text-right text-white font-bold break-all">{value}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3">
          <dt style={{ color: "var(--text-muted)" }}>Total</dt>
          <dd className="font-black" style={{ color: "var(--gold)", fontVariantNumeric: "tabular-nums" }}>
            {Number(order.total || 0).toLocaleString("fr-FR")} FCFA
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>Articles</p>
        {items.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>{order.summary || "Commande"}</p>
        ) : items.map((item, i) => {
          const row = asRecord(item);
          const qty = Number(row.qty ?? 1);
          const price = Number(row.price ?? row.amount ?? 0);
          const itemValue = presented.category === "GIFT_CARD"
            ? parseGiftCardItemValue(row) || (i === 0 ? presented.valueLabel : "")
            : i === 0
              ? presented.valueLabel
              : "";
          return (
            <div key={i} className="py-1" style={{ borderBottom: "1px solid var(--border)" }}>
              <div className="flex justify-between gap-3 text-sm" style={{ color: "var(--text-secondary)" }}>
                <span>{String(row.name ?? "Article")} ×{qty}</span>
                <span className="font-bold" style={{ color: "var(--gold)", fontVariantNumeric: "tabular-nums" }}>
                  {(price * (Number.isFinite(qty) ? qty : 1)).toLocaleString("fr-FR")} FCFA
                </span>
              </div>
              {itemValue && (
                <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                  valeur: <span className="font-bold text-white">{itemValue}</span>
                </p>
              )}
            </div>
          );
        })}
      </div>

      {presented.showCollectionPaymentBox ? (
        <section className="mt-4 rounded-2xl p-4" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
          <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--text-muted)" }}>Informations de paiement</p>
          <p className="text-sm text-white"><span style={{ color: "var(--text-muted)" }}>Mode choisi : </span><strong>{String(details.payment_label || order.payment_method || "—")}</strong></p>
          <p className="mt-2 text-sm text-white"><span style={{ color: "var(--text-muted)" }}>Procédure affichée au client : </span>{procedure || "—"}</p>
          <p className="mt-3 text-sm font-black text-white" style={{ fontVariantNumeric: "tabular-nums" }}>
            Montant à encaisser (frais inclus) : {Number(order.total || 0).toLocaleString("fr-FR")} FCFA
          </p>
          <p className="mt-1 text-sm text-white/80" style={{ fontVariantNumeric: "tabular-nums" }}>{feeTitle} : {Number.isFinite(fee) ? fee.toLocaleString("fr-FR") : "0"} FCFA</p>
          <TransactionReceipt presented={presented} compact />
          {proof ? (
            <a href={proof} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-black text-black" style={{ background: "var(--gold)" }}>
              Voir la capture
            </a>
          ) : (
            <p className="mt-3 text-xs text-amber-200">Aucune capture jointe.</p>
          )}
        </section>
      ) : (
        <>
          <TransactionReceipt presented={presented} compact />
          {proof && (
            <a href={proof} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-black text-black" style={{ background: "var(--gold)" }}>
              Voir la capture
            </a>
          )}
        </>
      )}

      {sourceUrl && (
        <p className="text-xs mt-3 break-all" style={{ color: "var(--text-muted)" }}>
          Lien source : <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: "var(--gold)" }}>{sourceUrl}</a>
        </p>
      )}

      <label className="block mt-4 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
        STATUT
        <select
          value={workflow}
          disabled={busy === "status"}
          onChange={e => changeStatus(e.target.value as OrderWorkflow)}
          className="mt-1 w-full px-4 py-3 rounded-xl text-sm text-white outline-none"
          style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
        >
          {OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
        </select>
      </label>

      {workflow === "CANCELLED" && (
        <div className="mt-4">
          <label className="block text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            MOTIF D&apos;ANNULATION
            <textarea
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Motif de l'annulation (affiché dans l'historique client)"
              className="mt-1 w-full px-4 py-3 rounded-xl text-sm text-white outline-none resize-y"
              style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
            />
          </label>
          <button
            type="button"
            onClick={() => changeStatus("CANCELLED")}
            disabled={busy === "status"}
            className="mt-2 min-h-10 w-full rounded-xl text-xs font-black text-white disabled:opacity-50 active:scale-[0.96]"
            style={{ background: "#DC2626" }}
          >
            {busy === "status" ? "Enregistrement..." : "Enregistrer le motif d'annulation"}
          </button>
        </div>
      )}

      <label className="block mt-4 text-xs font-bold" style={{ color: "var(--text-muted)" }} htmlFor="real-cost">
        COÛT RÉEL (FCFA)
        <input
          id="real-cost"
          type="number"
          min="0"
          value={cost}
          onChange={event => setCost(event.target.value)}
          placeholder="Coût réel payé au fournisseur"
          className="mt-1 min-h-11 w-full rounded-xl px-4 text-sm text-white outline-none tabular-nums"
          style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
        />
      </label>
      <p className="mt-2 text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
        Bénéfice : {Number.isFinite(Number(cost)) && cost !== ""
          ? `${(payoutAmount - Number(cost)).toLocaleString("fr-FR")} FCFA`
          : "—"}
      </p>
      <button
        type="button"
        onClick={saveCost}
        disabled={busy === "cost"}
        className="mt-2 min-h-11 w-full rounded-xl text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
        style={{ background: "var(--gold)" }}
      >
        {busy === "cost" ? "Enregistrement..." : "Enregistrer le coût réel"}
      </button>

      <label className="block mt-4 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
        NOTE INTERNE
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Commentaire privé, invisible du client"
          className="mt-1 w-full px-4 py-3 rounded-xl text-sm text-white outline-none resize-y"
          style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
        />
      </label>
      <button
        type="button"
        onClick={saveNote}
        disabled={busy === "note"}
        className="mt-2 w-full py-2.5 rounded-xl text-sm font-black text-black disabled:opacity-50 active:scale-[0.96]"
        style={{ background: "var(--gold)", transition: "scale 150ms" }}
      >
        {busy === "note" ? "Enregistrement..." : "Enregistrer la note"}
      </button>

      <button
        type="button"
        onClick={sendInvoice}
        disabled={busy === "invoice" || !order.client_email}
        className="mt-3 w-full py-2.5 rounded-xl text-sm font-black text-white disabled:opacity-50 active:scale-[0.96]"
        style={{ background: "#1D4ED8", transition: "scale 150ms" }}
      >
        {busy === "invoice" ? "Envoi..." : "Envoyer la facture par email"}
      </button>

      {presented.profitability && (
        <section className="mt-4 rounded-2xl border border-[var(--gold)]/30 bg-[#111111] p-4">
          <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--gold)" }}>
            Rentabilité
          </p>
          <dl className="mt-2.5 flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt style={{ color: "var(--text-muted)" }}>Coût réel</dt>
              <dd className="font-bold text-white tabular-nums">
                {presented.profitability.cost.toLocaleString("fr-FR")} FCFA
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt style={{ color: "var(--text-muted)" }}>Bénéfice</dt>
              <dd className="font-black tabular-nums" style={{ color: "var(--gold)" }}>
                {presented.profitability.profit.toLocaleString("fr-FR")} FCFA
              </dd>
            </div>
            {presented.profitability.isPayout && (
              <div className="flex justify-between gap-3">
                <dt style={{ color: "var(--text-muted)" }}>Versement client</dt>
                <dd className="font-bold text-white tabular-nums">
                  {presented.profitability.payout.toLocaleString("fr-FR")} FCFA
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {error && <p className="text-xs mt-3" style={{ color: "#EF4444" }}>{error}</p>}
      {message && <p className="text-xs mt-3" style={{ color: "#10B981" }}>{message}</p>}
    </Modal>
    {toast && (
      <div
        role="status"
        className="fixed bottom-5 left-1/2 z-[80] -translate-x-1/2 px-4 py-3 rounded-full text-sm font-bold"
        style={{
          background: toast.ok ? "#065F46" : "#7F1D1D",
          color: "#fff",
          boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
        }}
      >
        {toast.text}
      </div>
    )}
    </>
  );
}
