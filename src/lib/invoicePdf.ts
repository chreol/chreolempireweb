import { readFile } from "fs/promises";
import { readFileSync } from "fs";
import path from "path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { COMPANY } from "@/lib/companyInfo";
import { workflowOf } from "@/lib/orderWorkflow";
import { paymentProcedureText } from "@/lib/services";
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
const BLACK = rgb(0.05, 0.05, 0.05);
const MUTED = rgb(0.36, 0.36, 0.36);
const BORDER = rgb(0.87, 0.85, 0.80);
const PANEL_BG = rgb(0.98, 0.975, 0.96);
const ROW_ALT = rgb(0.975, 0.968, 0.945);
const BLUE = rgb(0.12, 0.35, 0.72);
const GREEN = rgb(0.08, 0.52, 0.27);
const GREEN_BG = rgb(0.90, 0.97, 0.92);
const AMBER = rgb(0.71, 0.42, 0.04);
const AMBER_BG = rgb(0.99, 0.95, 0.86);
const RED = rgb(0.76, 0.16, 0.16);
const RED_BG = rgb(0.99, 0.91, 0.91);
const WHITE = rgb(1, 1, 1);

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

function drawFooter(page: PDFPage, width: number, font: PDFFont, bold: PDFFont) {
  page.drawLine({ start: { x: 36, y: 54 }, end: { x: width - 36, y: 54 }, thickness: 0.8, color: GOLD });
  page.drawText(
    toWinAnsi(`${COMPANY.name} - ${COMPANY.headquarters}`),
    { x: 36, y: 40, size: 8, font: bold, color: BLACK },
  );
  page.drawText(
    toWinAnsi(`RCCM : ${COMPANY.rccm}  |  NIU : ${COMPANY.niu}  |  Tél : ${COMPANY.phone}`),
    { x: 36, y: 28, size: 8, font, color: MUTED },
  );
  page.drawText(
    toWinAnsi(`Email : ${COMPANY.email}  |  Site web : ${COMPANY.website}`),
    { x: 36, y: 16, size: 7.5, font, color: MUTED },
  );
}

export async function buildInvoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const rightEdge = width - 36;

  // En-tête société
  page.drawRectangle({ x: 0, y: height - 118, width, height: 118, color: BLACK });
  page.drawRectangle({ x: 0, y: height - 122, width, height: 4, color: GOLD });

  try {
    const logo = await readFile(path.join(process.cwd(), "public", "assets", "Logo_Chreol_Empire_revue-removebg-preview.png"));
    const image = await doc.embedPng(logo);
    page.drawImage(image, { x: 36, y: height - 98, width: 64, height: 64 });
  } catch {
    page.drawText("CE", { x: 48, y: height - 76, size: 22, font: bold, color: GOLD });
  }

  page.drawText(toWinAnsi(COMPANY.name), { x: 116, y: height - 42, size: 16, font: bold, color: GOLD });
  page.drawText(toWinAnsi(COMPANY.headquarters), { x: 116, y: height - 60, size: 9, font, color: WHITE });
  page.drawText(toWinAnsi(`RCCM : ${COMPANY.rccm}  |  NIU : ${COMPANY.niu}`), { x: 116, y: height - 75, size: 8, font, color: WHITE });
  page.drawText(toWinAnsi(`Tél : ${COMPANY.phone}  |  WhatsApp : ${COMPANY.whatsapp}`), { x: 116, y: height - 89, size: 8, font, color: WHITE });
  page.drawText(toWinAnsi(`${COMPANY.email}  |  ${COMPANY.website}`), { x: 116, y: height - 103, size: 8, font, color: WHITE });

  // Titre & date alignés à droite sans chevauchement
  const issued = new Date(data.createdAt);
  const dateLabel = Number.isNaN(issued.getTime())
    ? ""
    : issued.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

  page.drawText("FACTURE", { x: 36, y: height - 160, size: 22, font: bold, color: BLACK });
  drawRightText(page, clipToWidth(`N° ${data.id}`, bold, 10.5, 250), rightEdge, height - 152, 10.5, bold, GOLD);
  if (dateLabel) {
    drawRightText(page, `Émise le ${dateLabel}`, rightEdge, height - 168, 9, font, MUTED);
  }
  page.drawLine({ start: { x: 36, y: height - 178 }, end: { x: rightEdge, y: height - 178 }, thickness: 0.8, color: BORDER });

  // Bloc Client
  let cursorY = height - 194;
  page.drawText("CLIENT", { x: 36, y: cursorY, size: 8.5, font: bold, color: GOLD });
  cursorY -= 8;
  const clientBoxHeight = 56;
  page.drawRectangle({
    x: 36,
    y: cursorY - clientBoxHeight,
    width: width - 72,
    height: clientBoxHeight,
    color: PANEL_BG,
    borderColor: BORDER,
    borderWidth: 0.8,
  });
  page.drawText(clipToWidth(data.clientName || "Client", bold, 11, width - 96), { x: 48, y: cursorY - 17, size: 11, font: bold, color: BLACK });
  page.drawText(clipToWidth(`Email : ${data.clientEmail || "—"}`, font, 9.5, width - 96), { x: 48, y: cursorY - 33, size: 9.5, font, color: MUTED });
  page.drawText(clipToWidth(`Téléphone : ${data.clientPhone || "—"}`, font, 9.5, width - 96), { x: 48, y: cursorY - 47, size: 9.5, font, color: MUTED });
  cursorY -= clientBoxHeight + 16;

  // Bloc Informations de Commande (juste en dessous du bloc client)
  const labelX = 48;
  const detailMaxWidth = rightEdge - 12 - labelX;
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
  const rawPaymentMethodDisplay = resolvePaymentMethodName(orderDetailsObj, data.paymentMethod);
  const paymentMethodDisplay =
    presented.flow === "SELL" && presented.operatorLabel
      ? presented.operatorLabel
      : rawPaymentMethodDisplay !== "—"
        ? rawPaymentMethodDisplay
        : presented.operatorLabel || rawPaymentMethodDisplay;
  const paymentHeaderLabel = presented.flow === "SELL" ? "Opérateur de versement :" : "Mode de paiement :";
  const detailEntries = extractOrderDetailEntries(data);
  const detailFontSize = detailEntries.length > 5 ? 8 : 9;
  const detailLineStep = detailEntries.length > 5 ? 10.5 : 12.5;
  const wrappedDetailLines = detailEntries.flatMap((entry) =>
    wrapLinePreserve(`${entry.key} : ${entry.value}`, font, detailFontSize, detailMaxWidth, 4),
  );
  const infoBoxHeight = 48 + wrappedDetailLines.length * detailLineStep;

  if (cursorY - (infoBoxHeight + 24) < 100) {
    drawFooter(page, width, font, bold);
    page = doc.addPage([595.28, 841.89]);
    cursorY = height - 48;
  }

  page.drawText("INFORMATIONS DE COMMANDE", { x: 36, y: cursorY, size: 8.5, font: bold, color: GOLD });
  cursorY -= 8;

  page.drawRectangle({
    x: 36,
    y: cursorY - infoBoxHeight,
    width: width - 72,
    height: infoBoxHeight,
    color: PANEL_BG,
    borderColor: BORDER,
    borderWidth: 0.8,
  });

  const valueX = presented.flow === "SELL" ? 176 : 160;
  let infoY = cursorY - 17;

  // Mode de paiement / Opérateur de versement + Statut
  page.drawText(paymentHeaderLabel, { x: labelX, y: infoY, size: 9, font, color: MUTED });

  const statusInfo = resolveStatusDisplay(data.status, data.paymentStatus);
  const badgeW = Math.max(66, bold.widthOfTextAtSize(statusInfo.label, 8.5) + 18);
  const badgeX = rightEdge - 12 - badgeW;
  const statLabelW = font.widthOfTextAtSize("Statut :", 9);
  const statLabelX = badgeX - statLabelW - 8;
  const paymentMaxW = Math.max(80, statLabelX - valueX - 10);
  page.drawText(clipToWidth(paymentMethodDisplay, bold, 9.5, paymentMaxW), { x: valueX, y: infoY, size: 9.5, font: bold, color: BLACK });

  page.drawRectangle({ x: badgeX, y: infoY - 4, width: badgeW, height: 16, color: statusInfo.bg, borderColor: statusInfo.color, borderWidth: 0.6 });
  const statusTextW = bold.widthOfTextAtSize(statusInfo.label, 8.5);
  page.drawText(statusInfo.label, { x: badgeX + (badgeW - statusTextW) / 2, y: infoY, size: 8.5, font: bold, color: statusInfo.color });
  page.drawText("Statut :", { x: statLabelX, y: infoY, size: 9, font, color: MUTED });

  // Détails dynamiques de la transaction ([Clé] : [Valeur])
  infoY -= 16;
  wrappedDetailLines.forEach((lineText) => {
    page.drawText(lineText, { x: labelX, y: infoY, size: detailFontSize, font, color: BLACK });
    infoY -= detailLineStep;
  });

  // Référence de la transaction
  infoY -= 3;
  page.drawText("Référence transaction :", { x: labelX, y: infoY, size: 9, font, color: MUTED });
  page.drawText(clipToWidth(data.id, bold, 9, detailMaxWidth - (valueX - labelX)), { x: valueX, y: infoY, size: 9, font: bold, color: BLACK });

  cursorY -= infoBoxHeight + 18;

  // Tableau des articles
  const colQtyRight = 362;
  const colPriceRight = 456;
  const colAmountRight = 549;
  const descMaxWidth = 264;

  const drawTableHeader = (topY: number) => {
    page.drawRectangle({ x: 36, y: topY - 22, width: width - 72, height: 22, color: BLACK });
    page.drawText("Désignation", { x: 46, y: topY - 15, size: 9, font: bold, color: GOLD });
    drawRightText(page, "Qté", colQtyRight, topY - 15, 9, bold, GOLD);
    drawRightText(page, "Prix", colPriceRight, topY - 15, 9, bold, GOLD);
    drawRightText(page, "Montant", colAmountRight, topY - 15, 9, bold, GOLD);
  };

  drawTableHeader(cursorY);
  let y = cursorY - 22;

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
    const rowHeight = nameLines.length > 1 ? 32 : 22;

    if (y - rowHeight < 185) {
      drawFooter(page, width, font, bold);
      page = doc.addPage([595.28, 841.89]);
      y = height - 48;
      drawTableHeader(y);
      y -= 22;
    }

    if (index % 2 === 0) {
      page.drawRectangle({ x: 36, y: y - rowHeight, width: width - 72, height: rowHeight, color: ROW_ALT });
    }
    page.drawLine({ start: { x: 36, y: y - rowHeight }, end: { x: rightEdge, y: y - rowHeight }, thickness: 0.4, color: BORDER });

    const textY = y - 14;
    nameLines.forEach((txt, idx) => {
      page.drawText(txt, { x: 46, y: textY - idx * 11, size: 9, font, color: BLACK });
    });
    drawRightText(page, String(line.qty), colQtyRight, textY, 9, font, BLACK);
    drawRightText(page, money(line.unit), colPriceRight, textY, 9, font, BLACK);
    drawRightText(page, money(line.lineTotal), colAmountRight, textY, 9, bold, BLACK);

    y -= rowHeight;
  });

  // Calcul cohérent des totaux : Prix de base === somme exacte des articles
  const base = normalizedLines.reduce((sum, line) => sum + line.lineTotal, 0);
  const grandTotal = Math.round(Number.isFinite(data.total) && data.total > 0 ? data.total : base);
  const totalFees = Math.max(0, grandTotal - base);

  const explicitCommission = Math.max(0, Math.round(Number.isFinite(data.commission) ? data.commission : 0));
  const explicitOperatorFee = Math.max(0, Math.round(Number.isFinite(data.operatorFee) ? (data.operatorFee ?? 0) : 0));
  const commLabel = dedupeText(data.commissionLabel || "Frais") || "Frais";
  const opLabel = dedupeText(data.operatorFeeLabel || "Frais opérateur") || "Frais opérateur";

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

  const neededTotalsHeight = 56 + feeRows.length * 18;
  if (y - neededTotalsHeight < 185) {
    drawFooter(page, width, font, bold);
    page = doc.addPage([595.28, 841.89]);
    y = height - 60;
  }

  // Bloc des Totaux
  y -= 18;
  const totalsLeft = 296;
  const totalsLabelMaxW = 148;

  page.drawText("Prix de base", { x: totalsLeft, y, size: 10, font, color: MUTED });
  drawRightText(page, money(base), colAmountRight, y, 10, bold, BLACK);
  y -= 18;

  for (const feeRow of feeRows) {
    page.drawText(clipToWidth(feeRow.label, font, 9.5, totalsLabelMaxW), { x: totalsLeft, y, size: 9.5, font, color: MUTED });
    drawRightText(page, money(feeRow.amount), colAmountRight, y, 9.5, font, BLACK);
    y -= 18;
  }

  y -= 4;
  page.drawRectangle({ x: totalsLeft - 10, y: y - 10, width: rightEdge - (totalsLeft - 10), height: 28, color: BLACK });
  page.drawRectangle({ x: totalsLeft - 10, y: y - 10, width: 4, height: 28, color: GOLD });
  const totalBarLabel = presented.flow === "SELL" ? "MONTANT À RECEVOIR" : "TOTAL À PAYER";
  page.drawText(totalBarLabel, { x: totalsLeft + 2, y: y - 1, size: 10.5, font: bold, color: GOLD });
  drawRightText(page, money(grandTotal), colAmountRight, y - 1, 11, bold, WHITE);

  // Cachet bleu en bas à droite & bloc remerciement / annulation à gauche
  if (statusInfo.label === "ANNULÉE") {
    page.drawText("Commande annulée.", { x: 36, y: 122, size: 11.5, font: bold, color: RED });
    page.drawText(toWinAnsi(`Facture générée par ${COMPANY.name}.`), { x: 36, y: 104, size: 8.5, font, color: MUTED });
    page.drawText("Document récapitulatif d'annulation de commande.", { x: 36, y: 90, size: 8.5, font, color: MUTED });
  } else {
    page.drawText("Merci de votre confiance.", { x: 36, y: 122, size: 11.5, font: bold, color: BLACK });
    page.drawText(toWinAnsi(`Facture générée par ${COMPANY.name}.`), { x: 36, y: 104, size: 8.5, font, color: MUTED });
    page.drawText("Document valable comme justificatif de paiement.", { x: 36, y: 90, size: 8.5, font, color: MUTED });
  }

  let stamped = false;
  try {
    const seal = readFileSync(path.join(process.cwd(), "public", "Cachet", "Cachet CHREOL EMPIRE SARL.png"));
    const image = await doc.embedPng(seal);
    const dims = image.scaleToFit(126, 126);
    page.drawImage(image, {
      x: rightEdge - dims.width,
      y: 62,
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
