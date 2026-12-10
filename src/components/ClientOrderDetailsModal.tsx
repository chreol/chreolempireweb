"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import { X, RefreshCw, MessageCircle } from "lucide-react";
import { canDownloadInvoice } from "@/lib/companyInfo";
import { workflowOf } from "@/lib/orderWorkflow";
import { CONTACT, paymentProcedureText } from "@/lib/services";
import TransactionReceipt from "@/components/TransactionReceipt";
import { presentTransaction } from "@/lib/transactionPresenter";

export type ClientOrderStatusValue = "pending" | "processing" | "paid" | "completed" | "cancelled";

export type ClientOrderView = {
  id: string;
  orderId: string;
  date: string;
  service: string;
  details: string;
  amount: number;
  status: ClientOrderStatusValue;
  invoice: boolean;
  cancelReason: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  rawRow?: Record<string, unknown>;
};

export const CLIENT_STATUS_BADGE: Record<ClientOrderStatusValue, { label: string; emoji: string; bg: string; border: string; color: string }> = {
  pending: { label: "En attente", emoji: "🟠", bg: "#1A1500", border: "#C9A84C44", color: "#C9A84C" },
  processing: { label: "En cours de traitement", emoji: "🔵", bg: "#0F172A", border: "#3B82F644", color: "#60A5FA" },
  paid: { label: "Payée", emoji: "💳", bg: "#062019", border: "#10B98144", color: "#34D399" },
  completed: { label: "Livrée", emoji: "🟢", bg: "#0D1A0F", border: "#25D36644", color: "#25D366" },
  cancelled: { label: "Annulée", emoji: "🔴", bg: "#1A0A0A", border: "#EF444444", color: "#EF4444" },
};

const STATUS_BADGE = CLIENT_STATUS_BADGE;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try { return asRecord(JSON.parse(value)); } catch { return {}; }
  }
  return typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function mapOrderStatusToClient(status?: unknown, paymentStatus?: unknown): ClientOrderStatusValue {
  const s = String(status ?? "").trim().toLowerCase();
  const p = String(paymentStatus ?? "").trim().toLowerCase();
  if (s === "completed" || s === "completed_paid") return "completed";
  const flow = workflowOf(s, p);
  if (flow === "DELIVERED") return "completed";
  if (flow === "CANCELLED") return "cancelled";
  if (flow === "PAID") return "paid";
  if (flow === "PROCESSING") return "processing";
  return "pending";
}

export function toClientOrder(row: Record<string, unknown>): ClientOrderView {
  const details = asRecord(row.details);
  const mapped = mapOrderStatusToClient(row.status, row.payment_status);
  const fullId = String(row.id ?? "");
  const presented = presentTransaction(
    {
      id: fullId,
      summary: typeof row.summary === "string" ? row.summary : undefined,
      total: typeof row.total === "number" || typeof row.total === "string" ? row.total : undefined,
      payment_method: typeof row.payment_method === "string" ? row.payment_method : undefined,
      client_name: typeof row.client_name === "string" ? row.client_name : undefined,
      client_email: typeof row.client_email === "string" ? row.client_email : undefined,
      client_phone: typeof row.client_phone === "string" ? row.client_phone : undefined,
      details,
    },
    "client",
  );
  const rawCancel = typeof row.cancel_reason === "string" ? row.cancel_reason : details.cancelReason;
  return {
    id: fullId.slice(-8).toUpperCase(),
    orderId: fullId,
    date: String(row.created_at ?? ""),
    service: presented.serviceTitle || String(row.summary ?? details.service ?? "Commande"),
    details: String(row.summary ?? details.sourceUrl ?? details.service ?? ""),
    amount: Number(row.total ?? 0),
    status: mapped,
    invoice: canDownloadInvoice(String(row.status ?? ""), String(row.payment_status ?? "")),
    cancelReason: String(rawCancel ?? ""),
    clientName: String(row.client_name ?? "") || undefined,
    clientEmail: String(row.client_email ?? "") || undefined,
    clientPhone: String(row.client_phone ?? "") || undefined,
    rawRow: row,
  };
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

export type OrderDetailRow = { label: string; value: string };

const ORDER_DETAIL_LABELS: Record<string, string> = {
  coupon_type: "Type de coupon",
  coupon_value_eur: "Valeur du coupon (EUR)",
  coupon_code: "Code du coupon",
  payout_operator: "Opérateur",
  payout_phone: "Numéro de réception",
  payoutTarget: "Cible de versement",
  crypto_network: "Réseau crypto",
  cryptoNetwork: "Réseau crypto",
  wallet_address: "Adresse wallet",
  cryptoWallet: "Adresse wallet",
  crypto_qty: "Quantité crypto",
  paypal_email: "Email PayPal",
  paypalEmail: "Email PayPal",
  paypalId: "Compte PayPal",
  cardName: "Nom de la carte",
  card_name: "Nom de la carte",
  cardNumber: "Numéro de carte",
  card_number: "Numéro de carte",
  flow: "Type de transaction",
  collectionOperator: "Opérateur de paiement",
  serviceTotal: "Montant du service",
  depositAmount: "Montant à déposer",
  commission: "Commission",
  operatorFee: "Frais opérateur",
  payment_label: "Moyen de paiement",
  cancelReason: "Motif d'annulation",
};

const ORDER_DETAIL_EXCLUDED = new Set([
  "cost",
  "profit",
  "payout",
  "internal_note",
  "internalNote",
  "userId",
  "user_id",
  "service",
  "isPayoutService",
  "is_payout_service",
  "sourceUrl",
  "source_url",
  "payment_proof_url",
]);

type ServiceContext = {
  isCoupon: boolean;
  isCrypto: boolean;
  isUba: boolean;
  isPaypal: boolean;
};

function normalizeKey(key: string): string {
  return key
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatFcfa(value: unknown): string | null {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const formatted = Number.isInteger(num)
    ? num.toLocaleString("fr-FR")
    : num.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `${formatted} FCFA`;
}

function isEmptyDetailValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed === "{}" || trimmed === "[]") return true;
    if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
      try {
        return isEmptyDetailValue(JSON.parse(trimmed));
      } catch {
        return false;
      }
    }
    return false;
  }
  if (Array.isArray(value)) return value.length === 0 || value.every(isEmptyDetailValue);
  if (typeof value === "object") {
    const entries = Object.values(value as Record<string, unknown>);
    return entries.length === 0 || entries.every(isEmptyDetailValue);
  }
  return false;
}

/** Parse le champ `items` qu'il soit déjà un tableau ou une chaîne JSON. */
export function parseOrderItems(rawItems: unknown): Record<string, unknown>[] {
  if (!rawItems) return [];
  let source: unknown = rawItems;
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) return [];
    try {
      source = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  const list = Array.isArray(source) ? source : typeof source === "object" && source !== null ? [source] : [];
  return list
    .map((entry) => asRecord(entry))
    .filter((obj) => Object.keys(obj).length > 0);
}

function detectServiceContext(text: string): ServiceContext {
  const low = text.toLowerCase();
  return {
    isCoupon: /\b(coupon|pcs|transcash|neosurf|paysafecard|cashlib|tonéo|toneo|recharge\s*(pcs|transcash|neosurf)|carte\s*cadeau)\b/i.test(low),
    isCrypto: /\b(crypto|usdt|usdc|btc|bitcoin|eth|ethereum|trx|tron|bnb|sol|solana|trc20|erc20|bep20|wallet|blockchain)\b/i.test(low),
    isUba: /\b(uba|carte\s*(visa|mastercard|prépayée|prepayee)|prepaid)\b/i.test(low),
    isPaypal: /\bpaypal\b/i.test(low),
  };
}

function getItemNameLabel(ctx: ServiceContext): string {
  if (ctx.isCoupon) return "Type de coupon";
  if (ctx.isCrypto) return "Service crypto";
  if (ctx.isUba) return "Service carte";
  if (ctx.isPaypal) return "Service PayPal";
  return "Type de service";
}

function mapDetailSegmentKey(rawKey: string, value: string, ctx: ServiceContext): string {
  const k = normalizeKey(rawKey);
  if (["code", "code coupon", "code du coupon", "pin", "code pin", "voucher"].includes(k)) {
    return "Code du coupon";
  }
  if (["type", "valeur", "type / valeur", "type/valeur", "montant coupon", "produit"].includes(k)) {
    return "Type / Valeur";
  }
  if (["operateur", "operator", "reseau mobile", "moyen de reception"].includes(k)) {
    return "Opérateur";
  }
  if (["numero", "numero de reception", "telephone", "tel", "phone", "contact"].includes(k)) {
    if (ctx.isUba && /^[\d\s*-]{12,24}$/.test(value.trim())) return "Numéro de carte";
    return "Numéro de réception";
  }
  if (["nom", "beneficiaire", "nom du beneficiaire", "destinataire"].includes(k)) {
    return ctx.isUba ? "Nom de la carte" : "Nom du bénéficiaire";
  }
  if (["nom carte", "nom de la carte", "nom sur la carte", "titulaire", "card name", "cardholder"].includes(k)) {
    return "Nom de la carte";
  }
  if (["numero carte", "numero de carte", "n° carte", "card number", "carte"].includes(k)) {
    if (ctx.isUba || /^[\d\s*-]{8,24}$/.test(value.trim())) return "Numéro de carte";
    return "Type / Valeur";
  }
  if (["wallet", "adresse", "adresse wallet", "wallet address", "adresse crypto", "adresse de reception"].includes(k)) {
    return "Adresse wallet";
  }
  if (["reseau", "network", "blockchain", "chaine"].includes(k)) {
    return "Réseau crypto";
  }
  if (["quantite", "qty", "qte"].includes(k)) {
    return ctx.isCrypto ? "Quantité crypto" : "Quantité";
  }
  if (["email", "e mail", "mail", "email paypal", "paypal", "compte paypal"].includes(k)) {
    return ctx.isPaypal || k.includes("paypal") ? "Email PayPal" : "Email";
  }
  if (["hash", "txid", "tx", "reference", "ref"].includes(k)) {
    return "Référence";
  }
  if (["montant", "amount", "somme"].includes(k)) {
    return "Montant";
  }
  return ORDER_DETAIL_LABELS[rawKey] ?? rawKey.trim().replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function isCryptoWalletValue(seg: string, isCrypto: boolean): boolean {
  if (/\s/.test(seg)) return false;
  if (/^0x[a-fA-F0-9]{40}$/.test(seg)) return true;
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(seg)) return true;
  if (/^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(seg)) return true;
  if (isCrypto && /^[1-9A-HJ-NP-Za-km-z]{32,64}$/.test(seg)) return true;
  return false;
}

function parseItemDetailsLines(rawDetails: unknown, ctx: ServiceContext): OrderDetailRow[] {
  if (isEmptyDetailValue(rawDetails)) return [];

  if (typeof rawDetails === "object") {
    const obj = asRecord(rawDetails);
    const rows: OrderDetailRow[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (isEmptyDetailValue(v)) continue;
      const valStr = typeof v === "object" ? JSON.stringify(v) : String(v).trim();
      rows.push({ label: mapDetailSegmentKey(k, valStr, ctx), value: valStr });
    }
    return rows;
  }

  const text = String(rawDetails).trim();
  if (!text) return [];

  if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") {
        return parseItemDetailsLines(parsed, ctx);
      }
    } catch {
      // Continuer comme texte brut structuré
    }
  }

  const segments = text
    .split(/\r?\n|\|/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return [];

  const rows: OrderDetailRow[] = [];
  let hasStructuredField = false;

  for (const seg of segments) {
    // Format "Clé : Valeur" (sans couper les URLs http:// ou https://)
    const kvMatch = seg.match(/^([A-Za-zÀ-ÿ0-9\s/°'()._-]{2,35}?)\s*:\s*(.+)$/);
    if (kvMatch && !/^https?$/i.test(kvMatch[1].trim())) {
      const val = kvMatch[2].trim();
      if (val) {
        rows.push({ label: mapDetailSegmentKey(kvMatch[1], val, ctx), value: val });
        hasStructuredField = true;
      }
      continue;
    }

    // Email brut
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seg)) {
      rows.push({ label: ctx.isPaypal ? "Email PayPal" : "Email", value: seg });
      hasStructuredField = true;
      continue;
    }

    // Adresse wallet crypto brute
    if (isCryptoWalletValue(seg, ctx.isCrypto)) {
      rows.push({ label: "Adresse wallet", value: seg });
      hasStructuredField = true;
      continue;
    }

    // Opérateur + numéro (ex: "Express Union +237 123456987") ou numéro seul
    const opPhoneMatch = seg.match(/^(.*?)\s*(\+?\d[\d\s.-]{6,}\d)$/);
    if (opPhoneMatch) {
      const opPart = opPhoneMatch[1].trim();
      const phonePart = opPhoneMatch[2].trim();
      if (!opPart && ctx.isUba && !phonePart.startsWith("+") && phonePart.replace(/\D/g, "").length >= 13) {
        rows.push({ label: "Numéro de carte", value: phonePart });
      } else {
        if (opPart) rows.push({ label: "Opérateur", value: opPart });
        rows.push({ label: "Numéro de réception", value: phonePart });
      }
      hasStructuredField = true;
      continue;
    }

    // Réseau crypto connu seul
    if (ctx.isCrypto && /^(TRC20|ERC20|BEP20|BSC|SOL|SOLANA|BTC|BITCOIN|ETH|POLYGON|MATIC|TON|ARBITRUM|OPTIMISM|BASE|AVAX|LN|LIGHTNING)$/i.test(seg)) {
      rows.push({ label: "Réseau crypto", value: seg.toUpperCase() });
      hasStructuredField = true;
      continue;
    }

    // Segment libre (ex: "PCS Mastercard 150€")
    const alreadyHasType = rows.some((r) => r.label === "Type / Valeur");
    rows.push({ label: alreadyHasType ? "Détails" : "Type / Valeur", value: seg });
  }

  // Si un seul segment brut sans aucune extraction structurée, libeller sobrement "Détails"
  if (!hasStructuredField && rows.length === 1 && rows[0].label === "Type / Valeur") {
    rows[0].label = "Détails";
  }

  return rows;
}

function formatPaymentDetailsRows(rawPaymentDetails: unknown): OrderDetailRow[] {
  if (isEmptyDetailValue(rawPaymentDetails)) return [];
  const obj = asRecord(rawPaymentDetails);
  if (Object.keys(obj).length === 0) {
    const str = String(rawPaymentDetails).trim();
    return str ? [{ label: "Détails de paiement", value: str }] : [];
  }
  const rows: OrderDetailRow[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (isEmptyDetailValue(v)) continue;
    const str = typeof v === "object" ? JSON.stringify(v) : String(v).trim();
    const label = k === "instructions"
      ? "Instructions de paiement"
      : ORDER_DETAIL_LABELS[k] ?? k.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    rows.push({ label, value: str });
  }
  return rows;
}

/** Itère sur les clés du bloc `details`, parse les `items` et traduit les champs en libellés lisibles. */
export function renderOrderDetails(
  details: Record<string, unknown> | null | undefined,
  fallbackTotal?: number,
): OrderDetailRow[] {
  if (!details) return [];
  const rows: OrderDetailRow[] = [];
  const seen = new Set<string>();

  const pushRow = (label: string, value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const dedupeKey = `${label.toLowerCase()}::${trimmed.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    rows.push({ label, value: trimmed });
  };

  const parsedItems = parseOrderItems(details.items);
  const serviceHint = typeof details.service === "string" ? details.service : "";

  for (const item of parsedItems) {
    const itemName = typeof item.name === "string" ? item.name.trim() : "";
    const qty = Number(item.qty ?? 1);
    const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
    const rawItemDetails = item.details;
    const ctx = detectServiceContext(`${serviceHint} ${itemName} ${typeof rawItemDetails === "string" ? rawItemDetails : ""}`);

    if (itemName) {
      pushRow(getItemNameLabel(ctx), safeQty > 1 ? `${itemName} (×${safeQty})` : itemName);
    }

    for (const detailRow of parseItemDetailsLines(rawItemDetails, ctx)) {
      pushRow(detailRow.label, detailRow.value);
    }

    // Champs structurés éventuels directement portés par l'objet item
    for (const [k, v] of Object.entries(item)) {
      if (["id", "name", "price", "amount", "qty", "details", "image", "slug", "category"].includes(k)) continue;
      if (isEmptyDetailValue(v)) continue;
      const valStr = typeof v === "object" ? JSON.stringify(v) : String(v).trim();
      pushRow(mapDetailSegmentKey(k, valStr, ctx), valStr);
    }

    const unitPrice = Number(item.price ?? item.amount ?? 0);
    const computedAmount = Number.isFinite(unitPrice) && unitPrice > 0
      ? unitPrice * safeQty
      : parsedItems.length === 1
        ? Number(details.serviceTotal ?? details.depositAmount ?? details.total ?? fallbackTotal ?? 0)
        : 0;
    if (Number.isFinite(computedAmount) && computedAmount > 0) {
      const formatted = formatFcfa(computedAmount);
      if (formatted) pushRow("Montant à envoyer", formatted);
    }
  }

  for (const [key, rawValue] of Object.entries(details)) {
    if (ORDER_DETAIL_EXCLUDED.has(key) || key === "items") continue;
    if (rawValue === null || rawValue === undefined) continue;

    if (key === "paymentDetails" || key === "payment_details") {
      for (const pdRow of formatPaymentDetailsRows(rawValue)) {
        pushRow(pdRow.label, pdRow.value);
      }
      continue;
    }

    if (key === "commission") {
      const num = Number(rawValue);
      if (!Number.isFinite(num) || num <= 0) continue;
      const formatted = formatFcfa(num);
      if (formatted) pushRow("Commission", formatted);
      continue;
    }

    if (key === "operatorFee") {
      const num = Number(rawValue);
      if (!Number.isFinite(num) || num <= 0) continue;
      const formatted = formatFcfa(num);
      if (formatted) pushRow("Frais opérateur", formatted);
      continue;
    }

    if (key === "commissionLabel") {
      if (!(Number(details.commission) > 0)) continue;
    }
    if (key === "operatorFeeLabel") {
      if (!(Number(details.operatorFee) > 0)) continue;
    }

    if (parsedItems.length > 0 && ["serviceTotal", "depositAmount", "total", "flow"].includes(key)) {
      continue;
    }

    if (isEmptyDetailValue(rawValue)) continue;

    if (key === "serviceTotal" || key === "depositAmount") {
      const formatted = formatFcfa(rawValue);
      if (formatted) {
        const label = ORDER_DETAIL_LABELS[key] ?? key;
        pushRow(label, formatted);
      }
      continue;
    }

    if (key === "flow") {
      const flowStr = String(rawValue).trim().toLowerCase();
      const readable = flowStr === "payout"
        ? "Décaissement (Versement)"
        : flowStr === "collection"
          ? "Encaissement (Achat)"
          : String(rawValue).trim();
      pushRow("Type de transaction", readable);
      continue;
    }

    const label = ORDER_DETAIL_LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
    const value = typeof rawValue === "object" ? JSON.stringify(rawValue) : String(rawValue);
    pushRow(label, value);
  }

  return rows;
}

/** Construit les lignes « propres » des détails de transaction (frais, opérateur, wallet, items…). */
function buildTransactionRows(details: Record<string, unknown>): { label: string; value: string }[] {
  const items = Array.isArray(details.items) ? (details.items as unknown[]) : [];
  const lines: { label: string; value: string }[] = [];
  if (items.length > 0) {
    for (const item of items) {
      const it = (item && typeof item === "object") ? (item as Record<string, unknown>) : {};
      const name = String(it.name ?? "Article");
      const qty = String(it.qty ?? 1);
      const price = Number(it.price ?? it.amount ?? 0);
      lines.push({ label: `${name} — Qté ${qty}`, value: `${price.toLocaleString("fr-FR")} FCFA` });
    }
    return lines;
  }
  const push = (label: string, value: unknown) => {
    if (value === null || value === undefined) return;
    const str = typeof value === "object" ? JSON.stringify(value) : String(value);
    const trimmed = str.trim();
    if (trimmed === "") return;
    lines.push({ label, value: trimmed });
  };
  push("Service", details.service);
  push("Type de transaction", details.flow);
  push("Opérateur de collection", details.collectionOperator);
  push("Frais opérateur", details.operatorFee);
  push("Libellé frais opérateur", details.operatorFeeLabel);
  push("Commission", details.commission);
  push("Libellé commission", details.commissionLabel);
  push("Montant du service", details.serviceTotal);
  push("Montant à déposer", details.depositAmount);
  push("Versement client", details.payout);
  push("Wallet crypto", details.cryptoWallet);
  push("Réseau crypto", details.cryptoNetwork);
  push("Compte PayPal client", details.paypalId);
  push("Email PayPal", details.paypalEmail);
  push("Cible de versement", details.payoutTarget);
  const pd = details.payment_details;
  if (pd && typeof pd === "object") {
    const d = pd as Record<string, unknown>;
    const proc = paymentProcedureText(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, String(v ?? "")])));
    for (const [key, value] of Object.entries(d)) {
      push(key === "instructions" ? "Instructions" : key, value);
    }
    if (proc) push("Procédure de paiement", proc);
  }
  return lines;
}

export default function ClientOrderDetailsModal({
  order,
  onClose,
  onOrderUpdated,
}: {
  order: ClientOrderView;
  onClose: () => void;
  onOrderUpdated?: (updated: ClientOrderView) => void;
}) {
  const { data: session } = useSession();
  const [fetchedRaw, setFetchedRaw] = useState<Record<string, unknown> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const activeRaw =
    fetchedRaw && String(fetchedRaw.id ?? "").toLowerCase() === order.orderId.toLowerCase()
      ? fetchedRaw
      : order.rawRow ?? null;
  const card = activeRaw ? toClientOrder(activeRaw) : order;
  const rawOrder = activeRaw;
  const rawDetails =
    activeRaw && typeof activeRaw.details === "object" && activeRaw.details !== null
      ? (activeRaw.details as Record<string, unknown>)
      : null;

  const fetchFresh = useCallback(async () => {
    if (!order.orderId) return;
    const sessionUser = session?.user as { id?: string; email?: string | null } | null | undefined;
    const sessionUserId = sessionUser?.id?.trim() ?? "";
    const sessionEmail = sessionUser?.email?.toLowerCase().trim() ?? "";
    if (!sessionUserId && !sessionEmail) return;
    setRefreshing(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (sessionEmail) params.set("email", sessionEmail);
      if (sessionUserId) params.set("userId", sessionUserId);
      params.set("_t", String(Date.now()));
      const qs = params.toString();
      const res = await fetch(`/api/orders?${qs}`, { cache: "no-store" });
      if (!res.ok) throw new Error("refresh_failed");
      const rows: unknown[] = await res.json();
      const found = (Array.isArray(rows) ? rows : []).find(
        (row) => String(((row ?? {}) as Record<string, unknown>).id ?? "").toLowerCase() === order.orderId.toLowerCase(),
      ) as Record<string, unknown> | undefined;
      if (!found) return;
      setFetchedRaw(found);
      onOrderUpdated?.(toClientOrder(found));
    } catch {
      setError("Impossible de rafraîchir le statut. Veuillez réessayer.");
    } finally {
      setRefreshing(false);
    }
  }, [onOrderUpdated, order.orderId, session]);

  useEffect(() => {
    const sessionUser = session?.user as { id?: string; email?: string | null } | null | undefined;
    const sessionUserId = sessionUser?.id?.trim() ?? "";
    const sessionEmail = sessionUser?.email?.toLowerCase().trim() ?? "";
    if (!order.orderId || (!sessionUserId && !sessionEmail)) return;
    let cancelled = false;
    const runSilent = () => {
      const params = new URLSearchParams();
      if (sessionEmail) params.set("email", sessionEmail);
      if (sessionUserId) params.set("userId", sessionUserId);
      params.set("_t", String(Date.now()));
      fetch(`/api/orders?${params.toString()}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("refresh_failed"))))
        .then((rows: unknown[]) => {
          if (cancelled) return;
          const found = (Array.isArray(rows) ? rows : []).find(
            (row) => String(((row ?? {}) as Record<string, unknown>).id ?? "").toLowerCase() === order.orderId.toLowerCase(),
          ) as Record<string, unknown> | undefined;
          if (!found) return;
          setFetchedRaw(found);
          onOrderUpdated?.(toClientOrder(found));
          setError("");
        })
        .catch(() => {
          /* ignorer les erreurs silencieuses du rafraîchissement en arrière-plan */
        });
    };
    runSilent();
    const onFocus = () => runSilent();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") runSilent();
    }, 10000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [onOrderUpdated, order.orderId, session]);

  const details = rawDetails && Object.keys(rawDetails).length > 0 ? rawDetails : asRecord(card.details);
  const badge = STATUS_BADGE[card.status];
  const presented = presentTransaction(
    rawOrder
      ? {
          id: String(rawOrder.id ?? card.orderId),
          summary: typeof rawOrder.summary === "string" ? rawOrder.summary : card.service,
          total: typeof rawOrder.total === "number" || typeof rawOrder.total === "string" ? rawOrder.total : card.amount,
          payment_method: typeof rawOrder.payment_method === "string" ? rawOrder.payment_method : undefined,
          client_name: typeof rawOrder.client_name === "string" ? rawOrder.client_name : card.clientName,
          client_email: typeof rawOrder.client_email === "string" ? rawOrder.client_email : card.clientEmail,
          client_phone: typeof rawOrder.client_phone === "string" ? rawOrder.client_phone : card.clientPhone,
          details,
        }
      : {
          id: card.orderId,
          summary: card.service,
          total: card.amount,
          client_name: card.clientName,
          client_email: card.clientEmail,
          client_phone: card.clientPhone,
          details,
        },
    "client",
  );
  const waUrl = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
    `Bonjour Chreol Empire, je suis le client et je souhaite le suivi de ma commande de référence ${card.id} (statut : ${badge.label}). Merci.`,
  )}`;

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ background: "rgba(0,0,0,0.8)" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--gold)]/30 bg-[#0D0D0D] p-5 shadow-2xl sm:rounded-2xl sm:p-6"
        style={{ background: "#0D0D0D", border: "1px solid rgba(197,154,74,0.3)" }}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--gold)" }}>Historique commande</p>
            <h3 className="mt-1 text-xl font-black text-white">Commande #{card.id}</h3>
            <p className="mt-1 text-xs font-semibold text-white/55">Date : {card.date ? formatDate(card.date) : "—"}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/10 text-white/70 transition-colors hover:border-[var(--gold)]/50 hover:text-[var(--gold)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-full px-3 py-1 text-[10px] font-black" style={{ background: badge.bg, border: `1px solid ${badge.border}`, color: badge.color }}>
            {badge.emoji} {badge.label}
          </span>
        </div>

        <section className="mt-5 rounded-2xl border border-white/10 bg-[#111111] p-4">
          <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Informations Générales
          </p>
          <dl className="mt-3 flex flex-col gap-2">
            <div className="flex justify-between gap-3 text-sm">
              <dt style={{ color: "var(--text-muted)" }}>Date</dt>
              <dd className="text-right font-bold text-white">{card.date ? formatDate(card.date) : "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <dt style={{ color: "var(--text-muted)" }}>Référence</dt>
              <dd className="text-right font-bold text-white break-all">{card.id}</dd>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <dt style={{ color: "var(--text-muted)" }}>Service</dt>
              <dd className="text-right font-bold text-white">{presented.serviceTitle}</dd>
            </div>
            {presented.valueLabel && (
              <div className="flex justify-between gap-3 text-sm">
                <dt style={{ color: "var(--text-muted)" }}>Valeur</dt>
                <dd className="text-right font-bold text-white tabular-nums">{presented.valueLabel}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 text-sm">
              <dt style={{ color: "var(--text-muted)" }}>Email du client</dt>
              <dd className="text-right font-bold text-white break-all">{card.clientEmail || "—"}</dd>
            </div>
            <div className="flex justify-between gap-3 text-sm">
              <dt style={{ color: "var(--text-muted)" }}>Téléphone</dt>
              <dd className="text-right font-bold text-white">{card.clientPhone || "—"}</dd>
            </div>
          </dl>
        </section>

        {card.status === "cancelled" && (
          <p className="mt-3 rounded-xl border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs font-bold text-red-300">
            Commande annulée — Motif : {card.cancelReason || "—"}
          </p>
        )}

        <TransactionReceipt presented={presented} />

        {error && <p className="mt-3 text-xs" style={{ color: "#EF4444" }}>{error}</p>}

        <div className="mt-5 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => void fetchFresh()}
            disabled={refreshing}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--gold)] px-5 text-sm font-black text-black transition-transform duration-150 ease-out active:scale-[0.96] disabled:opacity-50"
          >
            <RefreshCw size={16} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Actualisation…" : "Actualiser le statut"}
          </button>
          {card.invoice && card.orderId && (
            <a
              href={`/api/invoices/${encodeURIComponent(card.orderId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--gold)]/50 px-5 text-sm font-black text-[var(--gold)] transition-colors hover:bg-[var(--gold)]/10"
            >
              Télécharger la facture PDF
            </a>
          )}
          {card.status !== "completed" && card.status !== "cancelled" && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#25D366]/50 px-5 text-sm font-black text-[#25D366] transition-colors hover:bg-[#25D366]/10"
            >
              <MessageCircle size={16} />
              Contacter le support sur WhatsApp
            </a>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
