import { readFile } from "fs/promises";
import { readFileSync } from "fs";
import path from "path";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { COMPANY } from "@/lib/companyInfo";
import { workflowOf } from "@/lib/orderWorkflow";
import { COUPON_RATES, paymentProcedureText } from "@/lib/services";
import { parseOrderItems, presentTransaction } from "@/lib/transactionPresenter";

export interface InvoiceLine {
  name: string;
  qty: number;
  price: number;
}

export interface InvoiceData {
  id: string;
  createdAt: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  summary?: string;
  paymentMethod?: string;
  transactionDetails?: string | Record<string, unknown>;
  paymentDetails?: Record<string, unknown>;
  orderDetails?: Record<string, unknown>;
  status?: string;
  paymentStatus?: string | null;
  cancelReason?: string;
  lines: InvoiceLine[];
  commission: number;
  commissionLabel: string;
  operatorFee?: number;
  operatorFeeLabel?: string;
  total: number;
}

const GOLD = rgb(0.788, 0.659, 0.298);
const GOLD_DARK = rgb(0.56, 0.42, 0.13);
const GOLD_SOFT = rgb(0.972, 0.945, 0.865);
const PAPER_BG = rgb(0.992, 0.986, 0.972);
const PAPER_STRIPE = rgb(0.955, 0.940, 0.902);
const WATERMARK_GOLD = rgb(0.91, 0.87, 0.77);
const WATERMARK_RED = rgb(0.95, 0.84, 0.84);
const BLACK = rgb(0.06, 0.06, 0.07);
const MUTED = rgb(0.35, 0.35, 0.37);
const BORDER = rgb(0.84, 0.79, 0.68);
const PANEL_BG = rgb(1, 0.997, 0.988);
const ROW_ALT = rgb(0.978, 0.964, 0.925);
const BLUE = rgb(0.12, 0.35, 0.72);
const GREEN = rgb(0.08, 0.52, 0.27);
const GREEN_BG = rgb(0.90, 0.97, 0.92);
const AMBER = rgb(0.71, 0.42, 0.04);
const AMBER_BG = rgb(0.99, 0.95, 0.86);
const RED = rgb(0.76, 0.16, 0.16);
const RED_BG = rgb(0.99, 0.91, 0.91);
const WHITE = rgb(1, 1, 1);

function capitalizeFirst(text: string): string {
  const clean = toWinAnsi(text);
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const WINANSI_EXTRAS = new Set([
  0x20AC, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030,
  0x0160, 0x2039, 0x0152, 0x017D, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022,
  0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x017E, 0x0178,
]);

function money(n: number): string {
  const safe = Math.round(Number.isFinite(n) ? n : 0);
  const grouped = Math.abs(safe).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${safe < 0 ? "-" : ""}${grouped} FCFA`;
}

/**
 * Normalise un texte pour la police standard Helvetica (WinAnsi).
 * Conserve les accents français (é, è, ê, à, ç, É, À...) tout en filtrant
 * les caractères hors WinAnsi (emojis, espaces fines \u202F, etc.).
 */
function toWinAnsi(text: string): string {
  const normalized = String(text ?? "")
    .normalize("NFC")
    .replace(/[\u202F\u00A0\u2009\u2007]/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/→/g, "->")
    .replace(/×/g, "x");

  let out = "";
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if ((code >= 0x20 && code <= 0x7E) || (code >= 0xA0 && code <= 0xFF) || WINANSI_EXTRAS.has(code)) {
      out += ch;
    } else if (code === 0x09 || code === 0x0A || code === 0x0D) {
      out += " ";
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Supprime les doublons accidentels de libellés (ex: "Frais de recharge UFAFrais de recharge UBA"). */
function dedupeText(text: string): string {
  const clean = toWinAnsi(text);
  if (clean.length < 6) return clean;
  if (clean.length % 2 === 0) {
    const half = clean.length / 2;
    if (clean.slice(0, half) === clean.slice(half)) {
      return clean.slice(0, half).trim();
    }
  }
  const repeatedFee = clean.match(/^(Frais\b[^]{3,}?)(Frais\s+de\b.*)$/i);
  if (repeatedFee) {
    return repeatedFee[2].trim();
  }
  return clean;
}

function clipToWidth(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const clean = toWinAnsi(text);
  if (!clean || font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let end = clean.length;
  while (end > 0 && font.widthOfTextAtSize(`${clean.slice(0, end)}...`, size) > maxWidth) {
    end -= 1;
  }
  return end > 0 ? `${clean.slice(0, end).trimEnd()}...` : "";
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number, maxLines = 2): string[] {
  const clean = toWinAnsi(text);
  if (!clean) return ["—"];
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(clipToWidth(word, font, size, maxWidth));
        current = "";
      }
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].filter(Boolean).join(" ");
        if (rest) lines.push(clipToWidth(rest, font, size, maxWidth));
        return lines.slice(0, maxLines);
      }
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length > 0 ? lines : [clipToWidth(clean, font, size, maxWidth)];
}

function wrapLinePreserve(text: string, font: PDFFont, size: number, maxWidth: number, maxLines = 4): string[] {
  const clean = toWinAnsi(text);
  if (!clean) return ["—"];
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  const pushChunkedWord = (word: string) => {
    let remaining = word;
    while (remaining && lines.length < maxLines) {
      let cut = remaining.length;
      while (cut > 1 && font.widthOfTextAtSize(remaining.slice(0, cut), size) > maxWidth) {
        cut -= 1;
      }
      const chunk = remaining.slice(0, cut);
      remaining = remaining.slice(cut);
      if (remaining) {
        lines.push(chunk);
      } else {
        current = chunk;
      }
    }
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = "";
      }
      if (lines.length >= maxLines - 1) {
        const rest = [word, ...words.slice(i + 1)].filter(Boolean).join(" ");
        lines.push(clipToWidth(rest, font, size, maxWidth));
        return lines.slice(0, maxLines);
      }
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        current = word;
      } else {
        pushChunkedWord(word);
      }
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length > 0 ? lines : [clipToWidth(clean, font, size, maxWidth)];
}

const PAYMENT_CODE_LABELS: Record<string, string> = {
  mtn: "MTN MoMo",
  momo: "MTN MoMo",
  orange: "Orange Money",
  om: "Orange Money",
  gimac: "GIMAC",
  crypto: "Crypto",
  usdt: "Crypto",
  paypal: "PayPal",
  uba: "UBA",
};

const GENERIC_PAYMENT_LABELS = new Set([
  "",
  "paiement manuel",
  "manuel",
  "manual",
  "autre",
  "other",
  "default",
]);

export function resolvePaymentMethodName(
  details?: Record<string, unknown> | null,
  rawMethod?: string | null,
): string {
  const candidates = [
    typeof details?.payment_label === "string" ? details.payment_label : "",
    typeof rawMethod === "string" ? rawMethod : "",
    typeof details?.payment_code === "string" ? details.payment_code : "",
    typeof details?.collectionOperator === "string" ? details.collectionOperator : "",
  ];

  for (const candidate of candidates) {
    const clean = toWinAnsi(candidate);
    const lower = clean.toLowerCase();
    if (!clean || GENERIC_PAYMENT_LABELS.has(lower)) continue;
    if (PAYMENT_CODE_LABELS[lower]) return PAYMENT_CODE_LABELS[lower];
    return clean;
  }

  return toWinAnsi(rawMethod ?? "") || "—";
}

const DETAIL_KEY_LABELS: Record<string, string> = {
  deposit_number: "Destinataire",
  account_name: "Titulaire",
  merchant_code: "Code marchand",
  merchant_name: "Marchand",
  ussd: "USSD",
  crypto_address: "Wallet Address",
  cryptowallet: "Wallet Address",
  wallet: "Wallet Address",
  walletaddress: "Wallet Address",
  wallet_address: "Wallet Address",
  crypto_network: "Réseau",
  cryptonetwork: "Réseau",
  paypal_email: "PayPal",
  paypalemail: "PayPal",
  payouttarget: "Destinataire",
  payout_target: "Destinataire",
  card: "Card",
  cardnumber: "Carte",
  card_number: "Carte",
  maskedcard: "Carte",
  clientid: "Client ID",
  client_id: "Client ID",
  holdername: "Nom",
  holder_name: "Nom",
};

function normalizeDetailKey(rawKey: string): string {
  const trimmed = toWinAnsi(rawKey).replace(/:$/, "").trim();
  if (!trimmed) return "Détail";
  const mapped = DETAIL_KEY_LABELS[trimmed.toLowerCase()];
  return mapped || trimmed;
}

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const REDUNDANT_PRESENTED_LABELS = new Set([
  "montant de base",
  "frais opérateur",
  "frais de transfert",
  "frais estimés",
  "frais",
  "total à payer",
  "montant total",
  "montant à payer",
]);

function normToken(text: string): string {
  return toWinAnsi(text).toLowerCase().replace(/\s+/g, " ").trim();
}

export function extractOrderDetailEntries(data: InvoiceData): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();

  const addEntry = (rawKey: string, rawValue: unknown) => {
    if (rawValue === null || rawValue === undefined) return;
    if (typeof rawValue === "object") return;
    const key = normalizeDetailKey(rawKey);
    const value = toWinAnsi(String(rawValue));
    if (!value || value === "—") return;
    const dedupeToken = `${key.toLowerCase()}::${value.toLowerCase()}`;
    if (seen.has(dedupeToken)) return;
    seen.add(dedupeToken);
    entries.push({ key, value });
  };

  const orderDetails = asObject(data.orderDetails);
  const flow = workflowOf(data.status ?? (data.paymentStatus ? undefined : "done"), data.paymentStatus);
  const paymentMethodDisplay = resolvePaymentMethodName(orderDetails, data.paymentMethod);

  // Source de vérité unique (Whitelist client) : garantit zéro fuite interne (coût, profit, note)
  // et zéro doublon/superflu avec le tableau ou les totaux.
  const syntheticDetails = orderDetails ?? {
    items: data.lines.map((line) => ({ name: line.name, qty: line.qty, price: line.price })),
  };
  const presented = presentTransaction(
    {
      id: data.id,
      summary: data.summary ?? data.lines[0]?.name,
      total: data.total,
      payment_method: data.paymentMethod,
      client_name: data.clientName,
      client_email: data.clientEmail,
      client_phone: data.clientPhone,
      details: syntheticDetails,
    },
    "client",
  );

  const singleLineNameNorm = data.lines.length === 1 ? normToken(data.lines[0]?.name ?? "") : "";
  const commLabelNorm = normToken(data.commissionLabel || "");
  const opLabelNorm = normToken(data.operatorFeeLabel || "");
  const paymentDisplayNorm = normToken(paymentMethodDisplay);
  const resolvedOpNorm = normToken(presented.operatorLabel);
  const grandTotal = Math.round(Number.isFinite(data.total) ? data.total : 0);
  const baseTotal = data.lines.reduce(
    (sum, line) => sum + Math.round((Number(line.price) || 0) * (Math.max(1, Math.round(Number(line.qty) || 1)))),
    0,
  );
  const hasSeparateFees = Math.max(0, grandTotal - baseTotal) > 0;

  for (const row of presented.serviceRows) {
    const labelNorm = normToken(row.label);
    const valNorm = normToken(row.value);
    if (!valNorm || valNorm === "—") continue;
    if (REDUNDANT_PRESENTED_LABELS.has(labelNorm)) continue;
    if (labelNorm === "commission" || (commLabelNorm && labelNorm === commLabelNorm) || (opLabelNorm && labelNorm === opLabelNorm)) {
      continue;
    }
    if (labelNorm === "type de service" && singleLineNameNorm && valNorm === singleLineNameNorm) {
      continue;
    }
    if (labelNorm === "opérateur de paiement" && paymentDisplayNorm && valNorm === paymentDisplayNorm) {
      continue;
    }
    if (labelNorm === "opérateur de réception" && presented.flow === "SELL" && (valNorm === paymentDisplayNorm || valNorm === resolvedOpNorm)) {
      continue;
    }
    if ((labelNorm === "montant à recevoir" || labelNorm === "montant à envoyer") && !hasSeparateFees) {
      const numericVal = Number(row.value.replace(/[^\d]/g, ""));
      if (Number.isFinite(numericVal) && numericVal > 0 && numericVal === grandTotal) {
        continue;
      }
    }
    if (labelNorm === "montant reçu") {
      const numericVal = Number(row.value.replace(/[^\d]/g, ""));
      if (Number.isFinite(numericVal) && numericVal > 0 && numericVal === baseTotal) {
        continue;
      }
    }
    addEntry(row.label, row.value);
  }

  // Instructions de dépôt uniquement pour les commandes encore en attente de paiement
  if (flow === "PENDING" && presented.showCollectionPaymentBox && presented.paymentRows.length > 0) {
    for (const row of presented.paymentRows) {
      const labelNorm = normToken(row.label);
      const valNorm = normToken(row.value);
      if (labelNorm === "opérateur" || labelNorm === "instructions") continue;
      if (paymentDisplayNorm && valNorm === paymentDisplayNorm) continue;
      addEntry(row.label, row.value);
    }
  }

  const cancelReason = toWinAnsi(
    data.cancelReason ||
      (orderDetails && typeof orderDetails.cancelReason === "string" ? orderDetails.cancelReason : ""),
  );
  if (flow === "CANCELLED" && cancelReason) {
    addEntry("Motif d'annulation", cancelReason);
  }

  if (entries.length === 0) {
    const phone = toWinAnsi(data.clientPhone ?? "");
    return phone ? [{ key: "Téléphone", value: phone }] : [{ key: "Détails", value: "—" }];
  }

  return entries;
}

export interface OrderRecordForInvoice {
  id: string;
  created_at?: string | null;
  summary?: string | null;
  total?: number | string | null;
  payment_method?: string | null;
  status?: string | null;
  payment_status?: string | null;
  client_name?: string | null;
  client_email?: string | null;
  client_phone?: string | null;
  cancel_reason?: string | null;
  details?: unknown;
}

export function buildInvoiceDataFromOrder(order: OrderRecordForInvoice): InvoiceData {
  const details = asObject(order.details) ?? {};
  const paymentDetails = asObject(details.payment_details) ?? undefined;
  const items = parseOrderItems(details.items);
  const total = Number(order.total ?? 0);
  const commission = Number(details.commission ?? 0);
  const operatorFee = Number(details.operatorFee ?? 0);
  const clientPhone = String(order.client_phone ?? "");
  const summary = String(order.summary ?? "");

  const presented = presentTransaction(
    {
      id: order.id,
      summary,
      total,
      payment_method: order.payment_method,
      client_name: order.client_name,
      client_email: order.client_email,
      client_phone: clientPhone,
      details,
    },
    "client",
  );

  const safeCommission = Number.isFinite(commission) ? commission : 0;
  const safeOperatorFee = Number.isFinite(operatorFee) ? operatorFee : 0;
  const fallbackBase = Math.max(0, total - safeCommission - safeOperatorFee) || total;

  let lines: InvoiceLine[];
  if (items.length <= 1) {
    const first = items[0] ?? {};
    const qtyRaw = Number(first.qty ?? 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1;
    const rawPrice = Number(first.price ?? 0);
    const price = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : fallbackBase;
    const title = presented.serviceTitle || String(first.name ?? summary) || "Commande";
    lines = [{ name: title, qty, price }];
  } else {
    lines = items
      .map((row) => {
        const qtyRaw = Number(row.qty ?? 1);
        const priceRaw = Number(row.price ?? 0);
        return {
          name: String(row.name ?? "Article"),
          qty: Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1,
          price: Number.isFinite(priceRaw) ? priceRaw : 0,
        };
      })
      .filter((line) => line.name);
    if (lines.length === 0) {
      lines = [{ name: presented.serviceTitle || summary || "Commande", qty: 1, price: fallbackBase }];
    }
  }

  const rawPaymentMethod = resolvePaymentMethodName(details, order.payment_method ?? "");
  const effectivePaymentMethod =
    presented.flow === "SELL" && presented.operatorLabel
      ? presented.operatorLabel
      : rawPaymentMethod !== "—"
        ? rawPaymentMethod
        : presented.operatorLabel || rawPaymentMethod;

  const cancelReason = String(
    order.cancel_reason ?? (typeof details.cancelReason === "string" ? details.cancelReason : ""),
  ).trim();

  return {
    id: order.id,
    createdAt: String(order.created_at ?? ""),
    clientName: String(order.client_name ?? ""),
    clientEmail: String(order.client_email ?? ""),
    clientPhone,
    summary,
    paymentMethod: effectivePaymentMethod,
    paymentDetails,
    orderDetails: details,
    transactionDetails: resolveTransactionDetails(details, clientPhone),
    status: String(order.status ?? ""),
    paymentStatus: typeof order.payment_status === "string" ? order.payment_status : null,
    cancelReason: cancelReason || undefined,
    lines,
    commission: safeCommission,
    commissionLabel: String(details.commissionLabel ?? "Frais"),
    operatorFee: safeOperatorFee,
    operatorFeeLabel: typeof details.operatorFeeLabel === "string" ? details.operatorFeeLabel : "",
    total: Number.isFinite(total) ? total : 0,
  };
}

function drawRightText(page: PDFPage, text: string, rightX: number, y: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>) {
  const safe = toWinAnsi(text);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, { x: rightX - w, y, size, font, color });
}

function resolveStatusDisplay(status?: string, paymentStatus?: string | null): { label: string; color: ReturnType<typeof rgb>; bg: ReturnType<typeof rgb> } {
  const raw = toWinAnsi(status ?? "").toUpperCase();
  if (raw === "LIVRÉE" || raw === "LIVREE") return { label: "LIVRÉE", color: GREEN, bg: GREEN_BG };
  if (raw === "PAYÉE" || raw === "PAYEE") return { label: "PAYÉE", color: GREEN, bg: GREEN_BG };
  if (raw === "ANNULÉE" || raw === "ANNULEE") return { label: "ANNULÉE", color: RED, bg: RED_BG };

  const flow = workflowOf(status ?? (paymentStatus ? undefined : "done"), paymentStatus);
  if (flow === "DELIVERED") return { label: "LIVRÉE", color: GREEN, bg: GREEN_BG };
  if (flow === "PAID") return { label: "PAYÉE", color: GREEN, bg: GREEN_BG };
  if (flow === "PROCESSING") return { label: "EN COURS", color: AMBER, bg: AMBER_BG };
  if (flow === "CANCELLED") return { label: "ANNULÉE", color: RED, bg: RED_BG };
  return { label: "EN ATTENTE", color: AMBER, bg: AMBER_BG };
}

function drawSeal(page: PDFPage, font: PDFFont, bold: PDFFont, x: number, y: number) {
  page.drawEllipse({ x, y, xScale: 52, yScale: 52, borderColor: BLUE, borderWidth: 2 });
  page.drawEllipse({ x, y, xScale: 44, yScale: 44, borderColor: BLUE, borderWidth: 0.8 });
  page.drawText("CHREOL EMPIRE", { x: x - 38, y: y + 8, size: 8, font: bold, color: BLUE });
  page.drawText("SARL", { x: x - 11, y: y - 5, size: 8, font: bold, color: BLUE });
  page.drawText(toWinAnsi("YAOUNDÉ"), { x: x - 20, y: y - 19, size: 7, font, color: BLUE });
}

function drawPageBackdrop(
  page: PDFPage,
  width: number,
  height: number,
  bold: PDFFont,
  isCancelled: boolean,
  logoImage: PDFImage | null,
) {
  // Fond ivoire texturé de la facture
  page.drawRectangle({ x: 0, y: 0, width, height, color: PAPER_BG });

  // Trame diagonale de sécurité confinée à l'intérieur du cadre
  const minX = 22;
  const maxX = width - 22;
  const minY = 64;
  const maxY = height - 126;
  for (let c = minX + minY + 12; c < maxX + maxY; c += 28) {
    const xStart = Math.max(minX, c - maxY);
    const xEnd = Math.min(maxX, c - minY);
    if (xStart >= xEnd) continue;
    page.drawLine({
      start: { x: xStart, y: c - xStart },
      end: { x: xEnd, y: c - xEnd },
      thickness: 0.35,
      color: PAPER_STRIPE,
      opacity: 0.65,
    });
  }

  // Logo Chreol Empire en filigrane centré en arrière-plan
  if (logoImage) {
    const wmSize = 250;
    page.drawImage(logoImage, {
      x: (width - wmSize) / 2,
      y: height * 0.22,
      width: wmSize,
      height: wmSize,
      opacity: isCancelled ? 0.10 : 0.15,
    });
  } else {
    page.drawText("CHREOL EMPIRE", {
      x: 132,
      y: height * 0.40,
      size: 44,
      font: bold,
      color: WATERMARK_GOLD,
      rotate: degrees(24),
      opacity: 0.28,
    });
  }

  if (isCancelled) {
    page.drawText(toWinAnsi("ANNULÉE"), {
      x: 195,
      y: height * 0.42,
      size: 46,
      font: bold,
      color: WATERMARK_RED,
      rotate: degrees(24),
      opacity: 0.26,
    });
  }

  // Double bordure officielle de facture + coins dorés
  page.drawRectangle({
    x: 14,
    y: 12,
    width: width - 28,
    height: height - 24,
    borderColor: BLACK,
    borderWidth: 1.4,
  });
  page.drawRectangle({
    x: 18.5,
    y: 16.5,
    width: width - 37,
    height: height - 33,
    borderColor: GOLD,
    borderWidth: 0.75,
  });

  const cs = 4.5;
  page.drawRectangle({ x: 18.5, y: height - 16.5 - cs, width: cs, height: cs, color: GOLD });
  page.drawRectangle({ x: width - 18.5 - cs, y: height - 16.5 - cs, width: cs, height: cs, color: GOLD });
  page.drawRectangle({ x: 18.5, y: 16.5, width: cs, height: cs, color: GOLD });
  page.drawRectangle({ x: width - 18.5 - cs, y: 16.5, width: cs, height: cs, color: GOLD });
}

interface UbaCardRenderInfo {
  card6: string;
  card4: string;
  clientId: string;
  fullName: string;
  amountText: string;
}

function drawUbaMiniCard(
  page: PDFPage,
  x: number,
  topY: number,
  w: number,
  h: number,
  font: PDFFont,
  bold: PDFFont,
  info: UbaCardRenderInfo,
) {
  const bottomY = topY - h;
  const redMid = rgb(0.737, 0.0, 0.078);
  const redBright = rgb(0.886, 0.043, 0.114);
  const redDark = rgb(0.486, 0.0, 0.051);
  const chipGold = rgb(0.89, 0.74, 0.44);

  // Ombre portée légère
  page.drawRectangle({ x: x + 2, y: bottomY - 2, width: w, height: h, color: BLACK, opacity: 0.16 });

  // Fond rouge dégradé UBA Prepaid
  page.drawRectangle({ x, y: bottomY, width: w, height: h, color: redMid });
  page.drawRectangle({ x, y: bottomY + h * 0.42, width: w * 0.65, height: h * 0.58, color: redBright, opacity: 0.55 });
  page.drawRectangle({ x: x + w * 0.45, y: bottomY, width: w * 0.55, height: h * 0.52, color: redDark, opacity: 0.45 });
  page.drawEllipse({ x: x + w * 0.82, y: topY - h * 0.18, xScale: w * 0.34, yScale: h * 0.34, color: WHITE, opacity: 0.08 });
  page.drawRectangle({ x, y: bottomY, width: w, height: h, borderColor: WHITE, borderWidth: 0.65, borderOpacity: 0.35 });

  // Ligne supérieure : Prepaid + Logo UBA
  page.drawText("Prepaid", { x: x + 11, y: topY - 14, size: 7, font, color: WHITE, opacity: 0.92 });
  drawRightText(page, "UBA", x + w - 24, topY - 16, 10.5, bold, WHITE);
  page.drawSvgPath("M 0 0 L 8 5.2 L 3.2 12 Z", { x: x + w - 21, y: topY - 7, color: WHITE });
  page.drawSvgPath("M 5.5 0 L 12.5 4.8 L 7.8 12 Z", { x: x + w - 21, y: topY - 7, color: WHITE, opacity: 0.88 });

  // Puce EMV dorée + sans-contact
  const chipX = x + 11;
  const chipY = topY - 41;
  const chipW = 21;
  const chipH = 15;
  page.drawRectangle({ x: chipX, y: chipY, width: chipW, height: chipH, color: chipGold, borderColor: GOLD_DARK, borderWidth: 0.55 });
  page.drawLine({ start: { x: chipX, y: chipY + chipH / 2 }, end: { x: chipX + chipW, y: chipY + chipH / 2 }, thickness: 0.45, color: BLACK, opacity: 0.25 });
  page.drawLine({ start: { x: chipX + chipW * 0.33, y: chipY }, end: { x: chipX + chipW * 0.33, y: chipY + chipH }, thickness: 0.45, color: BLACK, opacity: 0.25 });
  page.drawLine({ start: { x: chipX + chipW * 0.67, y: chipY }, end: { x: chipX + chipW * 0.67, y: chipY + chipH }, thickness: 0.45, color: BLACK, opacity: 0.25 });

  page.drawSvgPath("M 2 9 C 4 6.5 4 3.5 2 1", { x: x + w - 22, y: topY - 28, borderColor: WHITE, borderWidth: 1.1, borderOpacity: 0.88 });
  page.drawSvgPath("M 5 10.5 C 8 6.8 8 3.2 5 -0.5", { x: x + w - 22, y: topY - 28, borderColor: WHITE, borderWidth: 1.1, borderOpacity: 0.88 });
  page.drawSvgPath("M 8 12 C 12 7.2 12 2.8 8 -2", { x: x + w - 22, y: topY - 28, borderColor: WHITE, borderWidth: 1.1, borderOpacity: 0.88 });

  // Numéro de carte (6 premiers + masqués + 4 derniers)
  const g1 = info.card6.slice(0, 4).padEnd(4, "•");
  const g2 = info.card6.length >= 6 ? `${info.card6.slice(4, 6)}••` : "••••";
  const g3 = "••••";
  const g4 = info.card4 ? info.card4.slice(-4).padStart(4, "•") : "••••";
  const groups = [g1, g2, g3, g4];
  const stepX = (w - 22) / 4;
  groups.forEach((grp, idx) => {
    page.drawText(toWinAnsi(grp), {
      x: x + 11 + idx * stepX,
      y: topY - 62,
      size: 9.2,
      font: bold,
      color: WHITE,
    });
  });

  // Ligne inférieure : Client ID + Nom titulaire + VISA
  const idLabel = toWinAnsi(`ID  ${info.clientId || "••••••••••"}`);
  const idPillW = Math.min(w - 64, Math.max(54, bold.widthOfTextAtSize(idLabel, 6.2) + 10));
  page.drawRectangle({ x: x + 11, y: bottomY + 21, width: idPillW, height: 11, color: BLACK, opacity: 0.30 });
  page.drawText(clipToWidth(idLabel, bold, 6.2, idPillW - 6), { x: x + 14, y: bottomY + 24.5, size: 6.2, font: bold, color: WHITE });

  const holder = toWinAnsi((info.fullName || "TITULAIRE").toUpperCase());
  page.drawText(clipToWidth(`< ${holder}`, bold, 7.2, w - 62), { x: x + 11, y: bottomY + 9, size: 7.2, font: bold, color: WHITE });
  drawRightText(page, "VISA", x + w - 11, bottomY + 9, 10.5, bold, WHITE);

  // Badge montant rechargé sous la carte
  if (info.amountText) {
    const pillY = bottomY - 17;
    page.drawRectangle({ x, y: pillY, width: w, height: 14, color: GOLD_SOFT, borderColor: GOLD, borderWidth: 0.6 });
    const amtTxt = toWinAnsi(`Montant carte : + ${info.amountText}`);
    const txtW = bold.widthOfTextAtSize(amtTxt, 7.2);
    page.drawText(amtTxt, { x: x + Math.max(4, (w - txtW) / 2), y: pillY + 4, size: 7.2, font: bold, color: GOLD_DARK });
  }
}

interface CouponTicketRenderInfo {
  variant: "pcs" | "transcash";
  eurValue: number;
  maskedCode: string;
  codeLengthCount: number;
}

function drawDashedHorizontal(page: PDFPage, x1: number, x2: number, y: number, color: ReturnType<typeof rgb>) {
  const dash = 3.2;
  const gap = 2.4;
  for (let cx = x1; cx < x2; cx += dash + gap) {
    page.drawLine({
      start: { x: cx, y },
      end: { x: Math.min(x2, cx + dash), y },
      thickness: 0.55,
      color,
      opacity: 0.45,
    });
  }
}

function drawCouponMiniTicket(
  page: PDFPage,
  x: number,
  topY: number,
  w: number,
  h: number,
  font: PDFFont,
  bold: PDFFont,
  info: CouponTicketRenderInfo,
) {
  const bottomY = topY - h;
  const isPcs = info.variant === "pcs";
  const paperTop = rgb(0.985, 0.985, 0.97);
  const paperBottom = rgb(0.955, 0.948, 0.925);
  const codeBoxBg = rgb(0.863, 0.988, 0.906);
  const darkInk = rgb(0.08, 0.08, 0.08);
  const requiredLen = isPcs ? 10 : 12;

  // Ombre légère + fond papier ticket thermique
  page.drawRectangle({ x: x + 2, y: bottomY - 2, width: w, height: h, color: BLACK, opacity: 0.14 });
  page.drawRectangle({ x, y: bottomY, width: w, height: h, color: paperTop });
  page.drawRectangle({ x, y: bottomY, width: w, height: h * 0.45, color: paperBottom, opacity: 0.7 });
  page.drawRectangle({ x, y: bottomY, width: w, height: h, borderColor: BORDER, borderWidth: 0.8 });

  // Bandeau titre du coupon (PCS vs Transcash)
  if (isPcs) {
    const pcsText = "P C S";
    const pcsW = bold.widthOfTextAtSize(pcsText, 12.5);
    page.drawText(pcsText, { x: x + (w - pcsW) / 2, y: topY - 15, size: 12.5, font: bold, color: darkInk });
    const sub = "Recharge pour Cartes PCS MasterCard";
    const subW = font.widthOfTextAtSize(sub, 6.2);
    page.drawText(sub, { x: x + (w - subW) / 2, y: topY - 24, size: 6.2, font, color: MUTED });
  } else {
    const tcText = "transcash";
    const tcW = bold.widthOfTextAtSize(tcText, 11.5);
    page.drawText(tcText, { x: x + (w - tcW) / 2, y: topY - 15, size: 11.5, font: bold, color: darkInk });
    const sub = "RECHARGE POUR CARTES TRANSCASH";
    const subW = font.widthOfTextAtSize(sub, 5.8);
    page.drawText(sub, { x: x + (w - subW) / 2, y: topY - 24, size: 5.8, font, color: MUTED });
  }

  drawDashedHorizontal(page, x + 8, x + w - 8, topY - 29, MUTED);

  // Valeur du coupon + badge vert
  const valLabelTop = isPcs ? "CRÉDIT (VALEUR)" : "MONTANT CRÉDITÉ";
  page.drawText(toWinAnsi(valLabelTop), { x: x + 10, y: topY - 39, size: 6, font: bold, color: MUTED });
  page.drawText("Valeur du coupon", { x: x + 10, y: topY - 48, size: 6.8, font, color: MUTED });

  const valDisplay = info.eurValue > 0
    ? isPcs
      ? `${info.eurValue} €`
      : `${info.eurValue} EUR`
    : "—";
  const valBadgeText = toWinAnsi(valDisplay);
  const valBadgeW = Math.max(40, bold.widthOfTextAtSize(valBadgeText, 9.5) + 12);
  page.drawRectangle({
    x: x + w - 10 - valBadgeW,
    y: topY - 50,
    width: valBadgeW,
    height: 16,
    color: GREEN_BG,
    borderColor: GREEN,
    borderWidth: 0.6,
  });
  drawRightText(page, valBadgeText, x + w - 16, topY - 45.5, 9.5, bold, GREEN);

  let codeSectionTop = topY - 56;

  // Encadré valeur nette PCS (-7%) identique au site
  if (isPcs && info.eurValue > 0) {
    const commPct = COUPON_RATES.pcs.commission;
    const netEur = info.eurValue * (1 - commPct / 100);
    const netFcfa = Math.round(netEur * COUPON_RATES.pcs.rate);
    const netBoxY = topY - 76;
    page.drawRectangle({
      x: x + 9,
      y: netBoxY,
      width: w - 18,
      height: 21,
      color: GREEN_BG,
      borderColor: GREEN,
      borderWidth: 0.45,
      borderOpacity: 0.55,
    });
    page.drawText("Valeur nette", { x: x + 13, y: netBoxY + 12.5, size: 6.2, font: bold, color: darkInk });
    page.drawText(toWinAnsi(`Après -${commPct}% PCS`), { x: x + 13, y: netBoxY + 4.5, size: 5.8, font, color: MUTED });

    const netEurTxt = toWinAnsi(`${netEur.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
    const netFcfaTxt = toWinAnsi(`~ ${netFcfa.toLocaleString("fr-FR")} FCFA`);
    drawRightText(page, netEurTxt, x + w - 13, netBoxY + 12, 7.2, bold, GREEN);
    drawRightText(page, netFcfaTxt, x + w - 13, netBoxY + 4, 6, font, GREEN);

    codeSectionTop = netBoxY - 6;
  }

  drawDashedHorizontal(page, x + 8, x + w - 8, codeSectionTop, MUTED);

  // Code secret du coupon (strictement masqué côté client)
  const codeHeader = isPcs ? "CODE SECRET (10 CAR.)" : "VOTRE CODE (12 CHIFFRES)";
  page.drawText(toWinAnsi(codeHeader), { x: x + 10, y: codeSectionTop - 10, size: 5.8, font: bold, color: MUTED });

  const countBadge = `${info.codeLengthCount > 0 ? info.codeLengthCount : requiredLen}/${requiredLen}`;
  const countW = Math.max(24, bold.widthOfTextAtSize(countBadge, 5.8) + 8);
  page.drawRectangle({
    x: x + w - 10 - countW,
    y: codeSectionTop - 12.5,
    width: countW,
    height: 10,
    color: GREEN,
  });
  drawRightText(page, countBadge, x + w - 14, codeSectionTop - 9.5, 5.8, bold, WHITE);

  const codeBoxY = bottomY + 8;
  const codeBoxH = Math.max(18, codeSectionTop - 16 - codeBoxY);
  page.drawRectangle({
    x: x + 10,
    y: codeBoxY,
    width: w - 20,
    height: codeBoxH,
    color: codeBoxBg,
    borderColor: GREEN,
    borderWidth: 0.9,
  });

  const shownCode = toWinAnsi(info.maskedCode || "••••••••");
  const codeFontSize = shownCode.length > 14 ? 8.5 : 10;
  const codeW = bold.widthOfTextAtSize(shownCode, codeFontSize);
  page.drawText(shownCode, {
    x: x + Math.max(12, (w - codeW) / 2),
    y: codeBoxY + (codeBoxH - codeFontSize) / 2 + 2,
    size: codeFontSize,
    font: bold,
    color: darkInk,
  });
}

function drawFooter(page: PDFPage, width: number, font: PDFFont, bold: PDFFont) {
  page.drawLine({ start: { x: 36, y: 58 }, end: { x: width - 36, y: 58 }, thickness: 0.9, color: GOLD });
  page.drawText(
    toWinAnsi(`${COMPANY.name} - ${COMPANY.headquarters}`),
    { x: 36, y: 45, size: 8, font: bold, color: BLACK },
  );
  page.drawText(
    toWinAnsi(`RCCM : ${COMPANY.rccm}  |  NIU : ${COMPANY.niu}  |  Tél : ${COMPANY.phone}`),
    { x: 36, y: 34, size: 7.8, font, color: MUTED },
  );
  page.drawText(
    toWinAnsi(`Email : ${COMPANY.email}  |  Site web : ${COMPANY.website}`),
    { x: 36, y: 23, size: 7.5, font, color: MUTED },
  );
}

export async function buildInvoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const rightEdge = width - 36;
  const statusInfo = resolveStatusDisplay(data.status, data.paymentStatus);
  const isCancelled = statusInfo.label === "ANNULÉE";

  let logoImage: PDFImage | null = null;
  try {
    const logoBytes = await readFile(path.join(process.cwd(), "public", "assets", "Logo_Chreol_Empire_revue-removebg-preview.png"));
    logoImage = await doc.embedPng(logoBytes);
  } catch {
    logoImage = null;
  }

  drawPageBackdrop(page, width, height, bold, isCancelled, logoImage);

  // En-tête société encadré dans la bordure dorée
  page.drawRectangle({ x: 19, y: height - 118, width: width - 38, height: 101, color: BLACK });
  page.drawRectangle({ x: 19, y: height - 121.5, width: width - 38, height: 3.5, color: GOLD });
  page.drawLine({
    start: { x: 28, y: height - 25 },
    end: { x: width - 28, y: height - 25 },
    thickness: 0.5,
    color: GOLD_DARK,
  });

  if (logoImage) {
    page.drawImage(logoImage, { x: 36, y: height - 101, width: 62, height: 62 });
  } else {
    page.drawText("CE", { x: 48, y: height - 78, size: 22, font: bold, color: GOLD });
  }

  page.drawText(toWinAnsi(COMPANY.name), { x: 114, y: height - 45, size: 15.5, font: bold, color: GOLD });
  page.drawText(toWinAnsi(COMPANY.headquarters), { x: 114, y: height - 62, size: 9, font, color: WHITE });
  page.drawText(toWinAnsi(`RCCM : ${COMPANY.rccm}  |  NIU : ${COMPANY.niu}`), { x: 114, y: height - 76, size: 8, font, color: WHITE });
  page.drawText(toWinAnsi(`Tél : ${COMPANY.phone}  |  WhatsApp : ${COMPANY.whatsapp}`), { x: 114, y: height - 90, size: 8, font, color: WHITE });
  page.drawText(toWinAnsi(`${COMPANY.email}  |  ${COMPANY.website}`), { x: 114, y: height - 104, size: 8, font, color: WHITE });

  // Titre & cartouche référence alignée à droite
  const issued = new Date(data.createdAt);
  const dateLabel = Number.isNaN(issued.getTime())
    ? ""
    : issued.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

  page.drawText("FACTURE", { x: 36, y: height - 152, size: 22, font: bold, color: BLACK });
  page.drawRectangle({ x: 36, y: height - 158, width: 58, height: 2.5, color: GOLD });
  page.drawText(
    toWinAnsi(isCancelled ? "DOCUMENT RÉCAPITULATIF D'ANNULATION" : "JUSTIFICATIF OFFICIEL DE TRANSACTION"),
    { x: 36, y: height - 170, size: 7.5, font: bold, color: isCancelled ? RED : GOLD_DARK },
  );

  const refBoxW = 248;
  const refBoxX = rightEdge - refBoxW;
  page.drawRectangle({
    x: refBoxX,
    y: height - 172,
    width: refBoxW,
    height: 39,
    color: GOLD_SOFT,
    borderColor: GOLD,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: refBoxX, y: height - 172, width: 3, height: 39, color: GOLD_DARK });
  drawRightText(page, clipToWidth(`N° ${data.id}`, bold, 9.5, refBoxW - 18), rightEdge - 9, height - 149, 9.5, bold, GOLD_DARK);
  if (dateLabel) {
    drawRightText(page, `Émise le ${dateLabel}`, rightEdge - 9, height - 164, 8.5, font, MUTED);
  }
  page.drawLine({ start: { x: 36, y: height - 181 }, end: { x: rightEdge, y: height - 181 }, thickness: 0.75, color: BORDER });

  // Bloc Client
  let cursorY = height - 194;
  const clientBoxHeight = 70;
  page.drawRectangle({
    x: 36,
    y: cursorY - clientBoxHeight,
    width: width - 72,
    height: clientBoxHeight,
    color: PANEL_BG,
    opacity: 0.76,
    borderColor: BORDER,
    borderWidth: 0.85,
  });
  page.drawRectangle({ x: 36, y: cursorY - 18, width: width - 72, height: 18, color: GOLD_SOFT, opacity: 0.88 });
  page.drawLine({ start: { x: 36, y: cursorY - 18 }, end: { x: rightEdge, y: cursorY - 18 }, thickness: 0.6, color: BORDER });
  page.drawRectangle({ x: 36, y: cursorY - clientBoxHeight, width: 3.5, height: clientBoxHeight, color: GOLD });
  page.drawText("CLIENT", { x: 48, y: cursorY - 12.5, size: 8.5, font: bold, color: GOLD_DARK });

  page.drawText(clipToWidth(data.clientName || "Client", bold, 10.5, width - 96), { x: 48, y: cursorY - 33, size: 10.5, font: bold, color: BLACK });
  page.drawText(clipToWidth(`Email : ${data.clientEmail || "—"}`, font, 9, width - 96), { x: 48, y: cursorY - 47, size: 9, font, color: MUTED });
  page.drawText(clipToWidth(`Téléphone : ${data.clientPhone || "—"}`, font, 9, width - 96), { x: 48, y: cursorY - 60, size: 9, font, color: MUTED });
  cursorY -= clientBoxHeight + 14;

  // Bloc Informations de Commande (juste en dessous du bloc client)
  const labelX = 48;
  const orderDetailsObj = asObject(data.orderDetails);
  const presented = presentTransaction(
    {
      id: data.id,
      summary: data.summary ?? data.lines[0]?.name,
      total: data.total,
      payment_method: data.paymentMethod,
      client_name: data.clientName,
      client_email: data.clientEmail,
      client_phone: data.clientPhone,
      details: orderDetailsObj ?? {
        items: data.lines.map((line) => ({ name: line.name, qty: line.qty, price: line.price })),
      },
    },
    "client",
  );
  const findRow = (needle: string) => presented.serviceRows.find((r) => r.label.toLowerCase().includes(needle));
  const findRowVal = (needle: string): string => {
    const row = findRow(needle);
    return row ? (row.rawValue ?? row.value) : "";
  };

  const isUbaOrder = presented.category === "UBA";
  const couponTypeText = findRowVal("type de coupon");
  const isPcsCoupon = /pcs/i.test(couponTypeText);
  const isTranscashCoupon = /transcash/i.test(couponTypeText);
  const isCouponOrder = presented.category === "COUPON" && (isPcsCoupon || isTranscashCoupon);
  const hasVisualCard = isUbaOrder || isCouponOrder;

  const previewW = 178;
  const ubaCardH = 112;
  const couponTicketH = isPcsCoupon ? 124 : 100;
  const previewX = rightEdge - 14 - previewW;
  const detailMaxWidth = hasVisualCard ? previewX - 14 - labelX : rightEdge - 12 - labelX;

  const rawPaymentMethodDisplay = resolvePaymentMethodName(orderDetailsObj, data.paymentMethod);
  const paymentMethodDisplay =
    presented.flow === "SELL" && presented.operatorLabel
      ? presented.operatorLabel
      : rawPaymentMethodDisplay !== "—"
        ? rawPaymentMethodDisplay
        : presented.operatorLabel || rawPaymentMethodDisplay;
  const paymentHeaderLabel = presented.flow === "SELL" ? "Opérateur de versement :" : "Mode de paiement :";
  const detailEntries = extractOrderDetailEntries(data);
  const detailFontSize = detailEntries.length > 5 ? 8 : 8.8;
  const detailLineStep = detailEntries.length > 5 ? 10.5 : 12.5;
  const wrappedDetailLines = detailEntries.flatMap((entry) =>
    wrapLinePreserve(`${capitalizeFirst(entry.key)} : ${entry.value}`, font, detailFontSize, detailMaxWidth, 4),
  );

  const ubaAmountText = isUbaOrder ? (findRowVal("montant") || money(data.lines[0]?.price ?? 0)) : "";
  const visualBlockHeight = isUbaOrder
    ? ubaCardH + (ubaAmountText ? 22 : 6)
    : isCouponOrder
      ? couponTicketH + 6
      : 0;
  const linesHeight = wrappedDetailLines.length * detailLineStep;
  const bodyContentHeight = Math.max(linesHeight, visualBlockHeight);
  const infoBoxHeight = 68 + bodyContentHeight;

  if (cursorY - (infoBoxHeight + 24) < 105) {
    drawFooter(page, width, font, bold);
    page = doc.addPage([595.28, 841.89]);
    drawPageBackdrop(page, width, height, bold, isCancelled, logoImage);
    cursorY = height - 48;
  }

  page.drawRectangle({
    x: 36,
    y: cursorY - infoBoxHeight,
    width: width - 72,
    height: infoBoxHeight,
    color: PANEL_BG,
    opacity: 0.74,
    borderColor: BORDER,
    borderWidth: 0.85,
  });
  page.drawRectangle({ x: 36, y: cursorY - 18, width: width - 72, height: 18, color: GOLD_SOFT, opacity: 0.88 });
  page.drawLine({ start: { x: 36, y: cursorY - 18 }, end: { x: rightEdge, y: cursorY - 18 }, thickness: 0.6, color: BORDER });
  page.drawRectangle({ x: 36, y: cursorY - 40, width: width - 72, height: 22, color: ROW_ALT, opacity: 0.82 });
  page.drawLine({ start: { x: 36, y: cursorY - 40 }, end: { x: rightEdge, y: cursorY - 40 }, thickness: 0.5, color: BORDER });
  const infoAccentColor = isCancelled
    ? RED
    : isUbaOrder
      ? rgb(0.737, 0.0, 0.078)
      : isCouponOrder
        ? GREEN
        : BLUE;
  page.drawRectangle({ x: 36, y: cursorY - infoBoxHeight, width: 3.5, height: infoBoxHeight, color: infoAccentColor });
  page.drawText("INFORMATIONS DE COMMANDE", { x: 48, y: cursorY - 12.5, size: 8.5, font: bold, color: GOLD_DARK });

  const valueX = presented.flow === "SELL" ? 176 : 160;
  let infoY = cursorY - 32;

  // Mode de paiement / Opérateur de versement + Statut
  page.drawText(paymentHeaderLabel, { x: labelX, y: infoY, size: 8.8, font, color: MUTED });

  const badgeW = Math.max(66, bold.widthOfTextAtSize(statusInfo.label, 8.5) + 18);
  const badgeX = rightEdge - 12 - badgeW;
  const statLabelW = font.widthOfTextAtSize("Statut :", 8.8);
  const statLabelX = badgeX - statLabelW - 8;
  const paymentMaxW = Math.max(80, statLabelX - valueX - 10);
  page.drawText(clipToWidth(paymentMethodDisplay, bold, 9.5, paymentMaxW), { x: valueX, y: infoY, size: 9.5, font: bold, color: BLACK });

  page.drawRectangle({ x: badgeX, y: infoY - 4, width: badgeW, height: 15, color: statusInfo.bg, borderColor: statusInfo.color, borderWidth: 0.85 });
  const statusTextW = bold.widthOfTextAtSize(statusInfo.label, 8.2);
  page.drawText(statusInfo.label, { x: badgeX + (badgeW - statusTextW) / 2, y: infoY, size: 8.2, font: bold, color: statusInfo.color });
  page.drawText("Statut :", { x: statLabelX, y: infoY, size: 8.8, font, color: MUTED });

  // Détails dynamiques de la transaction ([Clé] : [Valeur])
  infoY -= 20;
  wrappedDetailLines.forEach((lineText) => {
    const colonIdx = lineText.indexOf(" : ");
    if (colonIdx > 0) {
      const prefix = `${lineText.slice(0, colonIdx)} : `;
      const rest = lineText.slice(colonIdx + 3);
      const prefixW = font.widthOfTextAtSize(prefix, detailFontSize);
      if (prefixW + bold.widthOfTextAtSize(rest, detailFontSize) <= detailMaxWidth) {
        page.drawText(prefix, { x: labelX, y: infoY, size: detailFontSize, font, color: MUTED });
        page.drawText(rest, { x: labelX + prefixW + 1.5, y: infoY, size: detailFontSize, font: bold, color: BLACK });
      } else {
        page.drawText(lineText, { x: labelX, y: infoY, size: detailFontSize, font, color: BLACK });
      }
    } else {
      page.drawText(lineText, { x: labelX, y: infoY, size: detailFontSize, font, color: BLACK });
    }
    infoY -= detailLineStep;
  });

  // Visuel de la carte UBA ou du ticket coupon PCS / Transcash à droite
  if (isUbaOrder) {
    const cardDigits = findRowVal("carte").replace(/\D/g, "");
    const clean6 = cardDigits.length >= 10 ? cardDigits.slice(0, 6) : cardDigits.slice(0, 4);
    const clean4 = cardDigits.length >= 4 ? cardDigits.slice(-4) : "";
    drawUbaMiniCard(page, previewX, cursorY - 48, previewW, ubaCardH, font, bold, {
      card6: clean6,
      card4: clean4,
      clientId: findRowVal("client id"),
      fullName: findRowVal("nom de la carte") || data.clientName,
      amountText: ubaAmountText,
    });
  } else if (isCouponOrder) {
    const valStr = findRow("valeur")?.value ?? "";
    const eurNum = Number(valStr.replace(/[^\d.,]/g, "").replace(",", ".")) || Number(orderDetailsObj?.coupon_value_eur ?? 0) || 0;
    const codeRow = findRow("code du coupon");
    const maskedCode = codeRow?.value ?? "";
    const codeRawClean = (codeRow?.rawValue ?? maskedCode).replace(/[-\s]/g, "");
    drawCouponMiniTicket(page, previewX, cursorY - 48, previewW, couponTicketH, font, bold, {
      variant: isPcsCoupon ? "pcs" : "transcash",
      eurValue: eurNum,
      maskedCode,
      codeLengthCount: codeRawClean.length,
    });
  }

  // Référence de la transaction en pied de carte (toujours sous la zone la plus basse)
  const refRowY = cursorY - infoBoxHeight + 9;
  page.drawLine({ start: { x: 44, y: refRowY + 11 }, end: { x: rightEdge - 8, y: refRowY + 11 }, thickness: 0.45, color: BORDER });
  page.drawText("Référence transaction :", { x: labelX, y: refRowY, size: 8.8, font, color: MUTED });
  page.drawText(clipToWidth(data.id, bold, 8.8, rightEdge - 14 - (labelX + 112)), { x: labelX + 112, y: refRowY, size: 8.8, font: bold, color: BLACK });

  cursorY -= infoBoxHeight + 16;

  // Tableau des articles structuré avec séparateurs verticaux
  const colQtyRight = 362;
  const colPriceRight = 456;
  const colAmountRight = 549;
  const descMaxWidth = 264;
  const divX1 = 324;
  const divX2 = 376;
  const divX3 = 468;

  const drawColumnDividers = (topY: number, bottomY: number, color: ReturnType<typeof rgb>, thickness: number) => {
    for (const dx of [divX1, divX2, divX3]) {
      page.drawLine({ start: { x: dx, y: topY }, end: { x: dx, y: bottomY }, thickness, color });
    }
  };

  const drawTableHeader = (topY: number) => {
    page.drawRectangle({ x: 36, y: topY - 23, width: width - 72, height: 23, color: BLACK });
    page.drawLine({ start: { x: 36, y: topY - 23 }, end: { x: rightEdge, y: topY - 23 }, thickness: 1.6, color: GOLD });
    page.drawText("Désignation", { x: 46, y: topY - 15.5, size: 9, font: bold, color: GOLD });
    drawRightText(page, "Qté", colQtyRight, topY - 15.5, 9, bold, GOLD);
    drawRightText(page, "Prix", colPriceRight, topY - 15.5, 9, bold, GOLD);
    drawRightText(page, "Montant", colAmountRight, topY - 15.5, 9, bold, GOLD);
    drawColumnDividers(topY - 2, topY - 22, GOLD_DARK, 0.45);
  };

  drawTableHeader(cursorY);
  let tableSegmentTop = cursorY;
  let y = cursorY - 23;

  const rawLines = data.lines.length > 0 ? data.lines : [{ name: "Commande", qty: 1, price: data.total }];
  const normalizedLines = rawLines.map((line) => {
    const qty = Number.isFinite(line.qty) && line.qty > 0 ? Math.round(line.qty) : 1;
    const unit = Number.isFinite(line.price) ? line.price : 0;
    const lineTotal = Math.round(unit * qty);
    return {
      name: dedupeText(line.name || "Article") || "Article",
      qty,
      unit,
      lineTotal,
    };
  });

  normalizedLines.forEach((line, index) => {
    const nameLines = wrapText(line.name, font, 9, descMaxWidth, 2);
    const rowHeight = nameLines.length > 1 ? 32 : 24;

    if (y - rowHeight < 190) {
      page.drawRectangle({
        x: 36,
        y,
        width: width - 72,
        height: tableSegmentTop - y,
        borderColor: BORDER,
        borderWidth: 0.9,
      });
      drawFooter(page, width, font, bold);
      page = doc.addPage([595.28, 841.89]);
      drawPageBackdrop(page, width, height, bold, isCancelled, logoImage);
      y = height - 48;
      tableSegmentTop = y;
      drawTableHeader(y);
      y -= 23;
    }

    page.drawRectangle({
      x: 36,
      y: y - rowHeight,
      width: width - 72,
      height: rowHeight,
      color: index % 2 === 0 ? PANEL_BG : ROW_ALT,
      opacity: 0.78,
    });
    page.drawLine({ start: { x: 36, y: y - rowHeight }, end: { x: rightEdge, y: y - rowHeight }, thickness: 0.45, color: BORDER });
    drawColumnDividers(y, y - rowHeight, BORDER, 0.45);

    const textY = y - 15;
    nameLines.forEach((txt, idx) => {
      page.drawText(txt, { x: 46, y: textY - idx * 11, size: 9, font: idx === 0 ? bold : font, color: BLACK });
    });
    drawRightText(page, String(line.qty), colQtyRight, textY, 9, font, BLACK);
    drawRightText(page, money(line.unit), colPriceRight, textY, 9, font, BLACK);
    drawRightText(page, money(line.lineTotal), colAmountRight, textY, 9, bold, BLACK);

    y -= rowHeight;
  });

  page.drawRectangle({
    x: 36,
    y,
    width: width - 72,
    height: tableSegmentTop - y,
    borderColor: BLACK,
    borderWidth: 0.85,
  });

  // Calcul cohérent des totaux : Prix de base === somme exacte des articles
  const base = normalizedLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const grandTotal = Math.round(Number.isFinite(data.total) && data.total > 0 ? data.total : base);
  const totalFees = Math.max(0, grandTotal - base);

  const explicitCommission = Math.max(0, Math.round(Number.isFinite(data.commission) ? data.commission : 0));
  const explicitOperatorFee = Math.max(0, Math.round(Number.isFinite(data.operatorFee) ? (data.operatorFee ?? 0) : 0));
  const commLabel = capitalizeFirst(dedupeText(data.commissionLabel || "Frais") || "Frais");
  const opLabel = capitalizeFirst(dedupeText(data.operatorFeeLabel || "Frais opérateur") || "Frais opérateur");

  const feeRows: { label: string; amount: number }[] = [];
  if (totalFees > 0) {
    if (
      explicitCommission > 0 &&
      explicitOperatorFee > 0 &&
      explicitCommission !== explicitOperatorFee &&
      explicitCommission + explicitOperatorFee === totalFees
    ) {
      feeRows.push({ label: commLabel, amount: explicitCommission });
      feeRows.push({ label: opLabel, amount: explicitOperatorFee });
    } else {
      const label = explicitCommission > 0 && explicitCommission === totalFees
        ? commLabel
        : explicitOperatorFee > 0 && explicitOperatorFee === totalFees
          ? opLabel
          : commLabel;
      feeRows.push({ label, amount: totalFees });
    }
  }

  const subCardHeight = 24 + feeRows.length * 18;
  const neededTotalsHeight = subCardHeight + 42;
  if (y - neededTotalsHeight < 185) {
    drawFooter(page, width, font, bold);
    page = doc.addPage([595.28, 841.89]);
    drawPageBackdrop(page, width, height, bold, isCancelled, logoImage);
    y = height - 60;
  }

  // Bloc des Totaux encadré avec accent doré
  y -= 14;
  const totalsLeft = 294;
  const totalsW = rightEdge - (totalsLeft - 10);
  const totalsLabelMaxW = 148;

  page.drawRectangle({
    x: totalsLeft - 10,
    y: y - subCardHeight,
    width: totalsW,
    height: subCardHeight,
    color: PANEL_BG,
    opacity: 0.80,
    borderColor: BORDER,
    borderWidth: 0.85,
  });
  page.drawRectangle({ x: totalsLeft - 10, y: y - subCardHeight, width: 3.5, height: subCardHeight, color: GOLD });

  let totY = y - 16;
  page.drawText("Prix de base", { x: totalsLeft + 2, y: totY, size: 9.5, font, color: MUTED });
  drawRightText(page, money(base), colAmountRight, totY, 9.5, bold, BLACK);

  for (const feeRow of feeRows) {
    totY -= 18;
    page.drawText(clipToWidth(feeRow.label, font, 9.2, totalsLabelMaxW), { x: totalsLeft + 2, y: totY, size: 9.2, font, color: MUTED });
    drawRightText(page, money(feeRow.amount), colAmountRight, totY, 9.2, font, BLACK);
  }

  const barY = y - subCardHeight - 28;
  page.drawRectangle({ x: totalsLeft - 10, y: barY, width: totalsW, height: 28, color: BLACK });
  page.drawRectangle({ x: totalsLeft - 10, y: barY, width: 4, height: 28, color: GOLD });
  page.drawLine({ start: { x: totalsLeft - 10, y: barY + 28 }, end: { x: rightEdge, y: barY + 28 }, thickness: 1.4, color: GOLD });
  const totalBarLabel = presented.flow === "SELL" ? "MONTANT À RECEVOIR" : "TOTAL À PAYER";
  page.drawText(totalBarLabel, { x: totalsLeft + 2, y: barY + 9.5, size: 10.5, font: bold, color: GOLD });
  drawRightText(page, money(grandTotal), colAmountRight, barY + 9.5, 11, bold, WHITE);

  // Encadré de certification à gauche & cachet bleu à droite
  page.drawRectangle({
    x: 36,
    y: 74,
    width: 318,
    height: 58,
    color: isCancelled ? RED_BG : GOLD_SOFT,
    borderColor: isCancelled ? RED : BORDER,
    borderWidth: 0.8,
  });
  page.drawRectangle({ x: 36, y: 74, width: 3.5, height: 58, color: isCancelled ? RED : GOLD_DARK });

  if (isCancelled) {
    page.drawText("Commande annulée.", { x: 48, y: 114, size: 11, font: bold, color: RED });
    page.drawText(toWinAnsi(`Facture générée par ${COMPANY.name}.`), { x: 48, y: 98, size: 8.5, font, color: MUTED });
    page.drawText("Document récapitulatif d'annulation de commande.", { x: 48, y: 84, size: 8.5, font, color: MUTED });
  } else {
    page.drawText("Merci de votre confiance.", { x: 48, y: 114, size: 11, font: bold, color: BLACK });
    page.drawText(toWinAnsi(`Facture générée par ${COMPANY.name}.`), { x: 48, y: 98, size: 8.5, font, color: MUTED });
    page.drawText("Document valable comme justificatif de paiement.", { x: 48, y: 84, size: 8.5, font, color: MUTED });
  }

  let stamped = false;
  try {
    const seal = readFileSync(path.join(process.cwd(), "public", "Cachet", "Cachet CHREOL EMPIRE SARL.png"));
    const image = await doc.embedPng(seal);
    const dims = image.scaleToFit(122, 122);
    page.drawImage(image, {
      x: rightEdge - dims.width,
      y: 66,
      width: dims.width,
      height: dims.height,
    });
    stamped = true;
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
    if (code !== "ENOENT") {
      console.error("[invoice-pdf] cachet non charge, facture sans cachet", err);
    }
  }
  if (!stamped) drawSeal(page, font, bold, rightEdge - 60, 120);

  drawFooter(page, width, font, bold);

  return doc.save();
}

export function resolveTransactionDetails(details: Record<string, unknown>, fallbackPhone?: string): string {
  const rawPayment = details.payment_details;
  const paymentObj = rawPayment && typeof rawPayment === "object" && !Array.isArray(rawPayment)
    ? (rawPayment as Record<string, unknown>)
    : {};
  const strMap = Object.fromEntries(Object.entries(paymentObj).map(([k, v]) => [k, String(v ?? "")]));
  const procedure = paymentProcedureText(strMap);
  if (procedure) return procedure;

  const wallet = typeof details.cryptoWallet === "string" ? details.cryptoWallet.trim() : "";
  const network = typeof details.cryptoNetwork === "string" ? details.cryptoNetwork.trim() : "TRC20";
  if (wallet) return `Wallet ${network} : ${wallet}`;

  const payoutTarget = typeof details.payoutTarget === "string" ? details.payoutTarget.trim() : "";
  if (payoutTarget) return payoutTarget;

  const paypalEmail = typeof details.paypalEmail === "string" ? details.paypalEmail.trim() : "";
  const payLabel = String(details.payment_label ?? "").toLowerCase();
  if (paypalEmail && payLabel.includes("paypal")) return `PayPal : ${paypalEmail}`;

  const phone = (fallbackPhone ?? "").trim();
  return phone ? `Tél : ${phone}` : "—";
}
