import { isPayoutService } from "@/lib/orderService";
import { CONTACT, CRYPTO_RATES, PAYPAL_RATES, cryptoPayUsdRate } from "@/lib/services";

export type PresenterAudience = "client" | "admin";

export type TransactionCategory =
  | "COUPON"
  | "UBA"
  | "PAYPAL"
  | "CRYPTO"
  | "GIFT_CARD"
  | "OTHER";

export type TransactionFlow = "BUY" | "SELL";

export type ReceiptRow = {
  label: string;
  value: string;
  rawValue?: string;
  highlight?: boolean;
  sensitive?: boolean;
};

export type ProfitabilitySummary = {
  cost: number;
  profit: number;
  payout: number;
  isPayout: boolean;
};

export type PresentedTransaction = {
  category: TransactionCategory;
  flow: TransactionFlow;
  serviceTitle: string;
  valueLabel: string;
  operatorLabel: string;
  paymentLabelTitle: string;
  actionRequired: string | null;
  showCollectionPaymentBox: boolean;
  serviceRows: ReceiptRow[];
  paymentRows: ReceiptRow[];
  profitability: ProfitabilitySummary | null;
};

export type OrderPresenterInput = {
  id?: string;
  summary?: string | null;
  total?: number | string | null;
  payment_method?: string | null;
  client_name?: string | null;
  client_email?: string | null;
  client_phone?: string | null;
  cost?: number | string | null;
  profit?: number | string | null;
  payout?: number | string | null;
  details?: unknown;
};

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      return asRecord(JSON.parse(value));
    } catch {
      return {};
    }
  }
  return typeof value === "object" ? (value as Record<string, unknown>) : {};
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
  const list = Array.isArray(source)
    ? source
    : typeof source === "object" && source !== null
      ? [source]
      : [];
  return list
    .map((entry) => asRecord(entry))
    .filter((obj) => Object.keys(obj).length > 0);
}

function str(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function formatFcfa(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0 FCFA";
  const rounded = Math.round(n);
  return `${rounded.toLocaleString("fr-FR")} FCFA`;
}

export function maskSensitiveCode(raw: string, kind: "coupon" | "card"): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (clean.includes("••••") || clean.includes("****")) {
    if (kind === "card" && clean.length >= 10) {
      const compact = clean.replace(/\s+/g, "");
      const head = compact.match(/^(\d{1,6})/)?.[1] ?? compact.slice(0, 6).replace(/[•*]/g, "");
      const tail = compact.match(/(\d{1,4})$/)?.[1] ?? compact.slice(-4).replace(/[•*]/g, "");
      if (head && tail) {
        return `${head} •••••• ${tail}`;
      }
    }
    return clean;
  }
  if (kind === "card") {
    const compact = clean.replace(/\s+/g, "");
    if (compact.length <= 6) return "••••";
    return `${compact.slice(0, 6)} •••••• ${compact.slice(-4)}`;
  }
  // Coupon : ex "0123654789" -> "0123••••89"
  if (clean.length > 6) {
    return `${clean.slice(0, 4)}••••${clean.slice(-2)}`;
  }
  if (clean.length >= 4) {
    return `${clean.slice(0, 2)}••••${clean.slice(-1)}`;
  }
  return "••••";
}

function humanizeOperatorName(raw: string): string {
  const low = raw.trim().toLowerCase();
  if (!low) return "";
  if (low === "orange" || low.includes("orange")) return "Orange Money";
  if (low === "mtn" || low.includes("mtn")) return "MTN MoMo";
  if (low === "gimac" || low.includes("gimac")) return "GIMAC";
  if (low === "iwopay" || low.includes("iwopay") || low.includes("iwomi")) return "Iwopay";
  if (low === "paypal" || low.includes("paypal")) return "PayPal";
  if (low === "crypto" || low.includes("crypto")) return "Crypto";
  if (low === "eu" || low.includes("express union")) return "Express Union";
  if (low === "yoomee" || low.includes("yoomee")) return "Yoomee Money";
  if (low === "uba") return "UBA";
  return raw.trim();
}

function splitDetailSegments(rawDetails: unknown): string[] {
  if (!rawDetails) return [];
  if (typeof rawDetails === "object") {
    return Object.entries(asRecord(rawDetails))
      .map(([k, v]) => `${k} : ${str(v)}`)
      .filter(Boolean);
  }
  return String(rawDetails)
    .split(/\r?\n|\|/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function findSegmentValue(segments: string[], keyPatterns: RegExp[]): string {
  for (const seg of segments) {
    const match = seg.match(/^([A-Za-zÀ-ÿ0-9\s/°'()._-]{2,40}?)\s*:\s*(.+)$/);
    if (!match || /^https?$/i.test(match[1].trim())) continue;
    const key = match[1].trim();
    if (keyPatterns.some((re) => re.test(key))) {
      return match[2].trim();
    }
  }
  return "";
}

function extractOperatorAndPhone(segments: string[]): { operator: string; phone: string } {
  let operator = findSegmentValue(segments, [/^op[ée]rateur/i, /^moyen/i]);
  let phone = findSegmentValue(segments, [/^num[ée]ro/i, /^t[ée]l[ée]phone/i, /^phone/i, /^tel$/i]);

  if (!operator || !phone) {
    for (const seg of segments) {
      if (seg.includes(":")) continue;
      const m = seg.match(/^(.*?)\s*(\+?\d[\d\s.-]{6,}\d)$/);
      if (m) {
        const opPart = m[1].trim();
        const phonePart = m[2].trim();
        if (opPart && !operator) operator = opPart;
        if (phonePart && !phone) phone = phonePart;
      }
    }
  }
  return { operator: humanizeOperatorName(operator), phone };
}

function extractCategory(order: OrderPresenterInput, details: Record<string, unknown>, items: Record<string, unknown>[]): TransactionCategory {
  const firstItem = items[0] ?? {};
  const primaryBlob = `${str(details.service)} ${str(details.sourceUrl)} ${str(order.summary)} ${str(firstItem.name)}`.toLowerCase();

  if (
    str(details.coupon_type) ||
    str(details.coupon_code) ||
    details.coupon_value_eur !== undefined ||
    primaryBlob.includes("coupon") ||
    primaryBlob.includes("transcash") ||
    /\bpcs\b/.test(primaryBlob) ||
    primaryBlob.includes("neosurf")
  ) {
    return "COUPON";
  }

  if (
    str(details.card_masked) ||
    str(details.client_id) ||
    primaryBlob.includes("uba")
  ) {
    return "UBA";
  }

  if (
    str(details.cryptoNetwork) ||
    str(details.crypto_network) ||
    details.crypto_qty !== undefined ||
    details.cryptoQty !== undefined ||
    primaryBlob.includes("crypto") ||
    /\b(usdt|usdc|btc|bitcoin|eth|ethereum|trx|tron|bnb|sol|solana)\b/.test(primaryBlob)
  ) {
    return "CRYPTO";
  }

  if (
    str(details.paypalId) ||
    str(details.paypal_id) ||
    primaryBlob.includes("paypal")
  ) {
    return "PAYPAL";
  }

  if (
    primaryBlob.includes("cartes-cadeaux") ||
    primaryBlob.includes("carte cadeau") ||
    /\b(psn|playstation|itunes|apple|roblox|robux|steam|razer|nintendo|google\s*play|pubg|amazon|netflix|spotify)\b/.test(primaryBlob)
  ) {
    return "GIFT_CARD";
  }

  return "OTHER";
}

function extractFlow(
  category: TransactionCategory,
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): TransactionFlow {
  if (category === "COUPON") return "SELL";
  if (category === "UBA" || category === "GIFT_CARD") return "BUY";

  const rawFlow = str(details.flow).toLowerCase();
  if (rawFlow === "sell") return "SELL";
  if (rawFlow === "buy") return "BUY";

  const firstItem = items[0] ?? {};
  const itemType = str(firstItem.type).toLowerCase();
  if (itemType === "sell") return "SELL";
  if (itemType === "buy") return "BUY";

  const blob = `${str(order.summary)} ${str(firstItem.name)}`.toLowerCase();
  if (/\b(vente|sell|rachat)\b/.test(blob)) return "SELL";
  if (/\b(achat|buy|recharge)\b/.test(blob)) return "BUY";

  return isPayoutService({
    summary: order.summary ?? undefined,
    details: {
      service: str(details.service) || undefined,
      sourceUrl: str(details.sourceUrl) || undefined,
      flow: rawFlow || null,
      is_payout_service: typeof details.is_payout_service === "boolean" ? details.is_payout_service : undefined,
    },
  })
    ? "SELL"
    : "BUY";
}

function pushNonEmpty(
  rows: ReceiptRow[],
  label: string,
  value: string,
  options?: { highlight?: boolean; sensitive?: boolean; rawValue?: string },
) {
  const trimmed = value.trim();
  if (!trimmed) return;
  const rawTrimmed = options?.rawValue?.trim();
  rows.push({
    label,
    value: trimmed,
    highlight: options?.highlight,
    sensitive: options?.sensitive,
    ...(rawTrimmed && rawTrimmed !== trimmed ? { rawValue: rawTrimmed } : {}),
  });
}

function buildPaymentRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  category: TransactionCategory,
): ReceiptRow[] {
  const rows: ReceiptRow[] = [];
  const opRaw = str(details.payment_label) || str(details.collectionOperator) || str(order.payment_method);
  const opLabel = humanizeOperatorName(opRaw);
  const pd = asRecord(details.payment_details ?? details.paymentDetails);

  pushNonEmpty(rows, "Opérateur", opLabel);
  if (category !== "PAYPAL") {
    pushNonEmpty(rows, "Code Marchand", str(pd.merchant_code));
    pushNonEmpty(rows, "Nom marchand", str(pd.merchant_name));
  }
  pushNonEmpty(rows, "Numéro de dépôt", str(pd.deposit_number));
  pushNonEmpty(rows, "Titulaire du compte", str(pd.account_name));
  pushNonEmpty(rows, "Code USSD", str(pd.ussd));
  pushNonEmpty(rows, "Wallet boutique", str(pd.crypto_address));
  pushNonEmpty(rows, "Réseau de dépôt", str(pd.crypto_network));
  pushNonEmpty(rows, "PayPal boutique", str(pd.paypal_email));
  pushNonEmpty(rows, "Instructions", str(pd.instructions));

  return rows;
}

function buildCouponRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
  audience: PresenterAudience,
): ReceiptRow[] {
  const firstItem = items[0] ?? {};
  const segments = splitDetailSegments(firstItem.details);

  // Type de coupon (sans la valeur numérique si présente)
  let couponType = str(details.coupon_type);
  if (!couponType) {
    const itemName = str(firstItem.name).replace(/^Échange\s+/i, "").trim();
    if (itemName) couponType = itemName;
    else if (segments[0] && !segments[0].includes(":")) {
      couponType = segments[0].replace(/\s*\d+(?:[.,]\d+)?\s*(?:€|EUR)\b/i, "").trim();
    }
  }
  if (couponType.toLowerCase() === "pcs") couponType = "PCS Mastercard";
  if (couponType.toLowerCase() === "transcash") couponType = "Transcash";

  // Valeur (ex: "150 €", sans le texte "PCS Mastercard")
  let eurValue = num(details.coupon_value_eur);
  if (eurValue <= 0) {
    const textForValue = `${segments[0] ?? ""} ${str(firstItem.amount)} ${str(firstItem.details)}`;
    const m = textForValue.match(/(\d+(?:[.,]\d+)?)\s*€/);
    if (m) eurValue = Number(m[1].replace(",", "."));
  }
  const valueDisplay = eurValue > 0 ? `${eurValue} €` : "";

  // Code du coupon
  const rawCode = str(details.coupon_code) || findSegmentValue(segments, [/^code/i, /^pin/i]);
  const codeDisplay = rawCode
    ? audience === "client"
      ? maskSensitiveCode(rawCode, "coupon")
      : rawCode
    : "";

  // Opérateur et numéro de réception
  const parsedOpPhone = extractOperatorAndPhone(segments);
  const payoutOperator = humanizeOperatorName(str(details.payout_operator)) || parsedOpPhone.operator;
  const payoutPhone = str(details.payout_phone) || parsedOpPhone.phone || str(order.client_phone);

  // Nom du bénéficiaire
  const beneficiary =
    str(details.beneficiary_name) ||
    findSegmentValue(segments, [/^nom/i, /^b[ée]n[ée]ficiaire/i]) ||
    str(order.client_name);

  // Montant à envoyer
  const sendAmount = num(firstItem.price) || num(details.serviceTotal) || num(order.total);

  const rows: ReceiptRow[] = [];
  pushNonEmpty(rows, "Type de coupon", couponType);
  pushNonEmpty(rows, "Valeur", valueDisplay);
  pushNonEmpty(rows, "Code du coupon", codeDisplay, { sensitive: true, rawValue: rawCode });
  pushNonEmpty(rows, "Opérateur de réception", payoutOperator);
  pushNonEmpty(rows, "Numéro de réception", payoutPhone);
  pushNonEmpty(rows, "Nom du bénéficiaire", beneficiary);
  if (sendAmount > 0) {
    pushNonEmpty(rows, "Montant à envoyer", formatFcfa(sendAmount), { highlight: true });
  }
  return rows;
}

function buildUbaRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
  audience: PresenterAudience,
): ReceiptRow[] {
  const firstItem = items[0] ?? {};
  const segments = splitDetailSegments(firstItem.details);

  const rawCard = str(details.card_masked) || findSegmentValue(segments, [/^carte/i, /^num[ée]ro\s*de\s*carte/i]);
  const cardDisplay = rawCard
    ? audience === "client"
      ? maskSensitiveCode(rawCard, "card")
      : rawCard
    : "";

  const clientId = str(details.client_id) || findSegmentValue(segments, [/^client\s*id/i]);
  const cardName =
    str(details.beneficiary_name) ||
    str(details.card_name) ||
    findSegmentValue(segments, [/^nom/i, /^titulaire/i]) ||
    str(order.client_name);
  const { phone: segPhone } = extractOperatorAndPhone(segments);
  const receptionPhone = str(order.client_phone) || segPhone;
  const sendAmount = num(firstItem.price) || num(details.serviceTotal) || num(order.total);

  const rows: ReceiptRow[] = [];
  pushNonEmpty(rows, "Numéro de carte", cardDisplay, { sensitive: true, rawValue: rawCard });
  pushNonEmpty(rows, "Client ID", clientId);
  pushNonEmpty(rows, "Nom de la carte", cardName);
  pushNonEmpty(rows, "Numéro de réception", receptionPhone);
  if (sendAmount > 0) {
    pushNonEmpty(rows, "Montant à envoyer", formatFcfa(sendAmount), { highlight: true });
  }
  return rows;
}

function formatEurCompact(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "";
  return Number.isInteger(val) ? `${val}€` : `${Number(val.toFixed(2))}€`;
}

function extractPaypalEurValue(details: Record<string, unknown>, items: Record<string, unknown>[]): number {
  const explicit = num(details.eurAmount);
  if (explicit > 0) return explicit;
  const firstItem = items[0] ?? {};
  const blob = `${str(firstItem.amount)} ${str(firstItem.details)}`;
  const match = blob.match(/(\d+(?:[.,]\d+)?)\s*€/);
  return match ? Number(match[1].replace(",", ".")) : 0;
}

function buildPaypalRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
  flow: TransactionFlow,
  audience: PresenterAudience,
): ReceiptRow[] {
  const firstItem = items[0] ?? {};
  const segments = splitDetailSegments(firstItem.details);

  const storedPaypalEmail = str(details.paypal_email);
  const safeStoredPaypalEmail =
    storedPaypalEmail && storedPaypalEmail.toLowerCase() !== CONTACT.paypalEmail.toLowerCase()
      ? storedPaypalEmail
      : "";

  const clientPaypal =
    str(details.paypalId) ||
    str(details.paypal_id) ||
    safeStoredPaypalEmail ||
    findSegmentValue(segments, [/^paypal/i, /^compte\s*paypal/i, /^email/i]) ||
    str(order.client_email);

  const explicitRate = num(details.rate);
  const defaultRate = flow === "BUY" ? PAYPAL_RATES.buyRate : PAYPAL_RATES.sellRate;
  const rateDisplay = `1 € = ${(explicitRate > 0 ? explicitRate : defaultRate).toLocaleString("fr-FR")} FCFA`;

  const rows: ReceiptRow[] = [];

  if (flow === "BUY") {
    const payOp = humanizeOperatorName(
      str(details.payment_label) || str(details.collectionOperator) || str(order.payment_method),
    );
    const fee = num(details.operatorFee) > 0 ? num(details.operatorFee) : num(details.commission);
    const totalPay = num(details.depositAmount) || num(order.total);

    pushNonEmpty(rows, "Identifiant PayPal", clientPaypal);
    pushNonEmpty(rows, "Taux", rateDisplay);
    pushNonEmpty(rows, "Opérateur de paiement", payOp);
    pushNonEmpty(rows, "Frais opérateur", formatFcfa(fee));
    if (totalPay > 0) {
      pushNonEmpty(rows, "Total à payer", formatFcfa(totalPay), { highlight: true });
    }
    return rows;
  }

  // SELL
  const eurValue = extractPaypalEurValue(details, items);
  const eurDisplay = formatEurCompact(eurValue);
  const payoutDetailsObj = asRecord(details.payout_details);
  const payoutTargetParts = str(details.payoutTarget).split("·").map((s) => s.trim());
  const parsedOpPhone = extractOperatorAndPhone(segments);
  const payoutOp =
    humanizeOperatorName(str(payoutDetailsObj.operator) || str(details.payout_operator) || payoutTargetParts[0] || "") ||
    parsedOpPhone.operator ||
    humanizeOperatorName(str(details.payment_label) || str(order.payment_method));
  const isCryptoPayout = payoutOp.toLowerCase() === "crypto";
  const payoutDestination =
    str(payoutDetailsObj.destination) ||
    (isCryptoPayout ? str(details.cryptoWallet) : "") ||
    str(details.payout_phone) ||
    payoutTargetParts[1] ||
    parsedOpPhone.phone ||
    str(order.client_phone);
  const beneficiary =
    str(payoutDetailsObj.beneficiary) ||
    str(details.beneficiary_name) ||
    findSegmentValue(segments, [/^nom/i, /^b[ée]n[ée]ficiaire/i]) ||
    str(order.client_name);
  const receiveAmount = num(firstItem.price) || num(details.serviceTotal) || num(order.total);

  pushNonEmpty(rows, "Valeur", eurDisplay);
  pushNonEmpty(rows, "Identifiant PayPal", clientPaypal);
  pushNonEmpty(rows, "Taux", rateDisplay);
  pushNonEmpty(rows, "Opérateur de réception", payoutOp);
  pushNonEmpty(
    rows,
    audience === "admin"
      ? (isCryptoPayout ? "Wallet à créditer" : "Numéro à créditer")
      : (isCryptoPayout ? "Wallet de réception" : "Numéro de réception"),
    payoutDestination,
  );
  pushNonEmpty(rows, "Nom du bénéficiaire", beneficiary);
  if (receiveAmount > 0) {
    pushNonEmpty(
      rows,
      audience === "admin" ? "Montant à payer" : "Montant à recevoir",
      formatFcfa(receiveAmount),
      { highlight: true },
    );
  }
  return rows;
}

function resolveCryptoUnit(details: Record<string, unknown>, items: Record<string, unknown>[], summary: string): string {
  const blob = `${str(items[0]?.name)} ${str(items[0]?.amount)} ${str(items[0]?.details)} ${summary}`.toUpperCase();
  for (const c of CRYPTO_RATES) {
    if (blob.includes(c.unit) || blob.includes(c.name.toUpperCase())) return c.unit;
  }
  return "";
}

function buildCryptoRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
  flow: TransactionFlow,
): ReceiptRow[] {
  const firstItem = items[0] ?? {};
  const segments = splitDetailSegments(firstItem.details);

  const network =
    str(details.cryptoNetwork) ||
    str(details.crypto_network) ||
    findSegmentValue(segments, [/^r[ée]seau/i, /^network/i]);

  const unit = resolveCryptoUnit(details, items, str(order.summary));
  const rawQty = num(details.crypto_qty ?? details.cryptoQty);
  let qtyDisplay = "";
  if (rawQty > 0) {
    const formattedQty = Number.isInteger(rawQty) ? String(rawQty) : rawQty.toFixed(6).replace(/\.?0+$/, "");
    qtyDisplay = unit ? `${formattedQty} ${unit}` : formattedQty;
  } else {
    const amountText = str(firstItem.amount);
    const qtyMatch = amountText.match(/(\d+(?:[.,]\d+)?)\s*(USDT|USDC|BTC|ETH|TRX|BNB|SOL|ADA|XRP)/i);
    if (qtyMatch) {
      qtyDisplay = `${qtyMatch[1]} ${qtyMatch[2].toUpperCase()}`;
    } else {
      const envoiMatch = findSegmentValue(segments, [/^envoi/i, /^quantit[ée]/i]);
      if (envoiMatch) qtyDisplay = envoiMatch;
    }
  }

  const rows: ReceiptRow[] = [];

  if (flow === "BUY") {
    const wallet =
      str(details.cryptoWallet) ||
      str(details.wallet_address) ||
      findSegmentValue(segments, [/^wallet/i, /^adresse/i]);
    const matchedCrypto = CRYPTO_RATES.find((c) => c.unit === unit);
    const explicitRate = num(details.rate);
    const rateVal = explicitRate > 0 ? explicitRate : (matchedCrypto?.sellRate ?? cryptoPayUsdRate());
    const rateUnit = matchedCrypto ? matchedCrypto.unit : "USD";
    const rateDisplay = `1 ${rateUnit} = ${rateVal.toLocaleString("fr-FR")} FCFA`;
    const baseFcfa = num(details.serviceTotal) || num(firstItem.price);
    const fee = num(details.operatorFee) > 0 ? num(details.operatorFee) : num(details.commission);
    const totalPay = num(details.depositAmount) || num(order.total) || (baseFcfa + fee);

    pushNonEmpty(rows, "Réseau", network);
    pushNonEmpty(rows, "Quantité crypto", qtyDisplay);
    pushNonEmpty(rows, "Adresse Wallet du client", wallet);
    pushNonEmpty(rows, "Taux", rateDisplay);
    if (baseFcfa > 0) {
      pushNonEmpty(rows, "Montant de base", formatFcfa(baseFcfa));
    }
    if (fee > 0) {
      pushNonEmpty(rows, "Frais opérateur", formatFcfa(fee));
    }
    if (totalPay > 0) {
      pushNonEmpty(rows, "Total à payer", formatFcfa(totalPay), { highlight: true });
    }
    return rows;
  }

  // SELL
  const parsedOpPhone = extractOperatorAndPhone(segments);
  const payoutOp =
    humanizeOperatorName(str(details.payout_operator)) ||
    parsedOpPhone.operator ||
    humanizeOperatorName(str(details.payment_label) || str(order.payment_method));
  const payoutPhone = str(details.payout_phone) || parsedOpPhone.phone || str(order.client_phone);
  const beneficiary =
    str(details.beneficiary_name) ||
    findSegmentValue(segments, [/^b[ée]n[ée]ficiaire/i, /^nom/i]) ||
    str(order.client_name);
  const receiveAmount = num(firstItem.price) || num(details.serviceTotal) || num(order.total);

  pushNonEmpty(rows, "Réseau", network);
  pushNonEmpty(rows, "Quantité crypto", qtyDisplay);
  pushNonEmpty(rows, "Opérateur de réception", payoutOp);
  pushNonEmpty(rows, "Numéro de réception", payoutPhone);
  pushNonEmpty(rows, "Nom du bénéficiaire", beneficiary);
  if (receiveAmount > 0) {
    pushNonEmpty(rows, "Montant à recevoir", formatFcfa(receiveAmount), { highlight: true });
  }
  return rows;
}

export function parseGiftCardItemValue(item: Record<string, unknown>): string {
  const segments = splitDetailSegments(item.details);
  const fromDetails = findSegmentValue(segments, [/^valeur(?:\s+de\s+la\s+carte)?/i, /^montant/i]);
  if (fromDetails) return fromDetails;

  const rawAmount = str(item.amount);
  if (rawAmount) {
    const beforeDash = rawAmount.split(/\s+[—–]\s+/)[0]?.trim() ?? "";
    const candidate = beforeDash || rawAmount;
    if (candidate && !/^\d+(?:[\s.,]\d+)?\s*(?:FCFA|XAF|F)?$/i.test(candidate)) {
      return candidate;
    }
  }

  const name = str(item.name);
  const nameMatch =
    name.match(/(\d+(?:[.,]\d+)?\s*(?:€|\$|£|USD|EUR|GBP|Robux|UC))(?=\s|$|[\[\](),])/i) ??
    name.match(/((?:€|\$|£)\s*\d+(?:[.,]\d+)?)/i);
  if (nameMatch) return nameMatch[1].trim();

  return "";
}

function extractGiftCardValue(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): string {
  const explicit =
    str(details.gift_card_value) ||
    str(details.card_value) ||
    str(details.cardValue);
  if (explicit) return explicit;

  const itemValues = items
    .map((it) => parseGiftCardItemValue(it))
    .filter(Boolean);
  if (itemValues.length > 0) {
    return itemValues.join(", ");
  }

  const summary = str(order.summary);
  const summaryMatch =
    summary.match(/(\d+(?:[.,]\d+)?\s*(?:€|\$|£|USD|EUR|GBP|Robux|UC))(?=\s|$|[\[\](),])/i) ??
    summary.match(/((?:€|\$|£)\s*\d+(?:[.,]\d+)?)/i);
  return summaryMatch ? summaryMatch[1].trim() : "";
}

function buildGiftCardRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): ReceiptRow[] {
  const serviceLabel = items.length > 0
    ? items
        .map((it) => {
          const name = str(it.name);
          const qty = Math.max(1, Math.round(num(it.qty) || 1));
          return qty > 1 ? `${name} (×${qty})` : name;
        })
        .filter(Boolean)
        .join(", ")
    : str(order.summary);

  const cardValue = extractGiftCardValue(order, details, items);

  const itemsBaseSum = items.reduce((sum, it) => {
    const qty = Math.max(1, Math.round(num(it.qty) || 1));
    return sum + num(it.price) * qty;
  }, 0);

  const baseAmount = num(details.serviceTotal) || itemsBaseSum || num(order.total);
  const fee = num(details.operatorFee) > 0 ? num(details.operatorFee) : num(details.commission);
  const totalAmount = num(details.depositAmount) || num(order.total) || baseAmount + fee;

  const rows: ReceiptRow[] = [];
  pushNonEmpty(rows, "Type de service", serviceLabel);
  pushNonEmpty(rows, "Valeur de la carte", cardValue);
  if (baseAmount > 0) {
    pushNonEmpty(rows, "Montant de base", formatFcfa(baseAmount));
  }
  if (fee > 0) {
    pushNonEmpty(rows, "Frais opérateur", formatFcfa(fee));
  }
  if (totalAmount > 0) {
    pushNonEmpty(rows, "Montant total", formatFcfa(totalAmount), { highlight: true });
  }
  return rows;
}

function buildOtherRows(
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): ReceiptRow[] {
  const rows: ReceiptRow[] = [];
  if (items.length > 0) {
    for (const it of items) {
      const name = str(it.name);
      const qty = Math.max(1, Math.round(num(it.qty) || 1));
      if (name) pushNonEmpty(rows, "Type de service", qty > 1 ? `${name} (×${qty})` : name);
      for (const seg of splitDetailSegments(it.details)) {
        const kv = seg.match(/^([A-Za-zÀ-ÿ0-9\s/°'()._-]{2,35}?)\s*:\s*(.+)$/);
        if (kv && !/^https?$/i.test(kv[1].trim())) {
          pushNonEmpty(rows, kv[1].trim(), kv[2].trim());
        } else {
          pushNonEmpty(rows, "Détails", seg);
        }
      }
    }
  } else if (str(order.summary)) {
    pushNonEmpty(rows, "Type de service", str(order.summary));
  }

  const opFee = num(details.operatorFee);
  const serviceCommission = num(details.commission);
  if (serviceCommission > 0 && serviceCommission !== opFee) {
    pushNonEmpty(rows, str(details.commissionLabel) || "Commission", formatFcfa(serviceCommission));
  }
  if (opFee > 0) {
    pushNonEmpty(rows, "Frais opérateur", formatFcfa(opFee));
  }
  const totalAmount = num(details.depositAmount) || num(details.serviceTotal) || num(order.total);
  if (totalAmount > 0) {
    pushNonEmpty(rows, "Montant total", formatFcfa(totalAmount), { highlight: true });
  }
  return rows;
}

function resolveServiceTitle(
  category: TransactionCategory,
  flow: TransactionFlow,
  order: OrderPresenterInput,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): string {
  switch (category) {
    case "PAYPAL":
      return flow === "SELL" ? "Vente de Paypal" : "Achat de PayPal";
    case "COUPON":
      return "Échange de Coupon";
    case "UBA":
      return "Recharge Carte UBA";
    case "CRYPTO":
      return flow === "SELL" ? "Vente de Crypto" : "Achat de Crypto";
    case "GIFT_CARD":
      return str(items[0]?.name) || str(order.summary) || "Carte Cadeau";
    default:
      return str(items[0]?.name) || str(order.summary) || str(details.service) || "Commande";
  }
}

function resolveValueLabel(
  order: OrderPresenterInput,
  category: TransactionCategory,
  details: Record<string, unknown>,
  items: Record<string, unknown>[],
): string {
  if (category === "PAYPAL") {
    return formatEurCompact(extractPaypalEurValue(details, items));
  }
  if (category === "COUPON") {
    let eur = num(details.coupon_value_eur);
    if (eur <= 0) {
      const firstItem = items[0] ?? {};
      const m = `${str(firstItem.amount)} ${str(firstItem.details)}`.match(/(\d+(?:[.,]\d+)?)\s*€/);
      if (m) eur = Number(m[1].replace(",", "."));
    }
    return formatEurCompact(eur);
  }
  if (category === "GIFT_CARD") {
    return extractGiftCardValue(order, details, items);
  }
  return "";
}

/**
 * Présentateur strict (Whitelist) pour les reçus Client & Admin.
 * Toute la logique métier (filtrage par service, masquage client, rentabilité admin) est centralisée ici.
 */
export function presentTransaction(
  order: OrderPresenterInput,
  audience: PresenterAudience,
): PresentedTransaction {
  const details = asRecord(order.details);
  const items = parseOrderItems(details.items);
  const category = extractCategory(order, details, items);
  const flow = extractFlow(category, order, details, items);

  let serviceRows: ReceiptRow[] = [];
  switch (category) {
    case "COUPON":
      serviceRows = buildCouponRows(order, details, items, audience);
      break;
    case "UBA":
      serviceRows = buildUbaRows(order, details, items, audience);
      break;
    case "PAYPAL":
      serviceRows = buildPaypalRows(order, details, items, flow, audience);
      break;
    case "CRYPTO":
      serviceRows = buildCryptoRows(order, details, items, flow);
      break;
    case "GIFT_CARD":
      serviceRows = buildGiftCardRows(order, details, items);
      break;
    default:
      serviceRows = buildOtherRows(order, details, items);
      break;
  }

  // Pour les décaissements (SELL : COUPON, PAYPAL SELL, CRYPTO SELL), pas de bloc d'encaissement boutique.
  const paymentRows =
    flow === "SELL" || category === "COUPON"
      ? []
      : buildPaymentRows(order, details, category);

  const serviceTitle = resolveServiceTitle(category, flow, order, details, items);
  const valueLabel = resolveValueLabel(order, category, details, items);

  const firstItem = items[0] ?? {};
  const firstItemSegments = splitDetailSegments(firstItem.details);
  const payoutDetailsObj = asRecord(details.payout_details);
  const payoutTargetParts = str(details.payoutTarget).split("·").map((s) => s.trim());
  const parsedOpPhone = extractOperatorAndPhone(firstItemSegments);

  const operatorLabel = humanizeOperatorName(
    str(payoutDetailsObj.operator) ||
      str(details.payout_operator) ||
      (flow === "SELL" ? payoutTargetParts[0] || parsedOpPhone.operator : "") ||
      str(details.payment_label) ||
      str(details.collectionOperator) ||
      str(order.payment_method),
  );

  const paymentLabelTitle = flow === "SELL" ? "Opérateur de versement" : "Moyen de paiement";

  let actionRequired: string | null = null;
  if (audience === "admin" && category === "PAYPAL" && flow === "SELL") {
    const totalFcfa = formatFcfa(num(firstItem.price) || num(details.serviceTotal) || num(order.total));
    const targetOp = operatorLabel || "Mobile Money";
    const isCryptoPayout = targetOp.toLowerCase() === "crypto";
    const targetDestValue =
      str(payoutDetailsObj.destination) ||
      (isCryptoPayout ? str(details.cryptoWallet) : "") ||
      str(details.payout_phone) ||
      payoutTargetParts[1] ||
      parsedOpPhone.phone ||
      str(order.client_phone);
    const targetBeneficiary =
      str(payoutDetailsObj.beneficiary) ||
      str(details.beneficiary_name) ||
      findSegmentValue(firstItemSegments, [/^nom/i, /^b[ée]n[ée]ficiaire/i]) ||
      str(order.client_name);
    const targetDest = [targetOp, targetDestValue].filter(Boolean).join(" ");
    const nameSuffix = targetBeneficiary ? ` (Nom : ${targetBeneficiary})` : "";
    actionRequired = `Action requise : Envoyer ${totalFcfa} au ${targetDest}${nameSuffix}`;
  }

  const showCollectionPaymentBox = flow === "BUY";

  let profitability: ProfitabilitySummary | null = null;
  if (audience === "admin") {
    const total = num(order.total);
    const fee = num(details.operatorFee) > 0 ? num(details.operatorFee) : 0;
    const depositAmount = num(details.depositAmount) > 0 ? num(details.depositAmount) : total;
    const payoutAmount = flow === "SELL" ? Math.max(0, depositAmount - fee) : depositAmount;
    const cost = order.cost !== undefined && order.cost !== null ? num(order.cost) : num(details.cost);
    const profit =
      order.profit !== undefined && order.profit !== null
        ? num(order.profit)
        : details.profit !== undefined && details.profit !== null
          ? num(details.profit)
          : Math.round((payoutAmount - cost) * 100) / 100;
    const payout = order.payout !== undefined && order.payout !== null ? num(order.payout) : num(details.payout);

    profitability = {
      cost,
      profit,
      payout,
      isPayout: flow === "SELL",
    };
  }

  return {
    category,
    flow,
    serviceTitle,
    valueLabel,
    operatorLabel,
    paymentLabelTitle,
    actionRequired,
    showCollectionPaymentBox,
    serviceRows,
    paymentRows,
    profitability,
  };
}
