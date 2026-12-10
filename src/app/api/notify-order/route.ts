export const runtime = "edge";

import { isAuthorizedInternal, unauthorized } from "@/lib/internalAuth";
import { normalizeOrderPhone, toWhatsAppNumber } from "@/lib/cmPhone";
import { CONTACT, ORANGE_MONEY_COMMERCE, MTN_MONEY, collectionFee, paymentDetailsFor, paymentMethodCode } from "@/lib/services";
import { authoritativeUnitPrice } from "@/config/promoConfig";
import { insertOrderWithMargin } from "@/lib/orderMargin";
import { isPayoutService } from "@/lib/orderService";

/** Base absolue des images utilisées dans les emails (les clients mail n'acceptent pas les chemins relatifs). */
const EMAIL_ASSET_BASE = "https://shop.chreolempire.com";

async function hmac32(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

async function buildMarkDoneUrl(
  p: NotifyPayload,
  action: "done" | "cancel",
): Promise<string> {
  const secret  = process.env.MARK_DONE_SECRET ?? process.env.BREVO_API_KEY ?? "chreolempire";
  const ts      = Math.floor(Date.now() / 1000).toString();
  const token   = await hmac32(secret, `${p.orderId}:${p.clientEmail}:${ts}`);
  const base    = process.env.NEXT_PUBLIC_SITE_URL ?? "https://shop.chreolempire.com";

  // Compact summary for order recap in delivery/cancel emails
  const summary = JSON.stringify({
    it: p.items.map(i => ({ n: i.name.slice(0, 50), t: i.price * i.qty, q: i.qty, d: i.details?.slice(0, 80) ?? "" })),
    tot: p.total,
    pm: p.paymentMethod,
    ph: p.clientPhone,
  });
  const s = btoa(Array.from(new TextEncoder().encode(summary)).map(b => String.fromCharCode(b)).join(""));

  const params  = new URLSearchParams({
    id:  p.orderId,
    to:  p.clientEmail,
    n:   p.clientName,
    ts,
    sig: token,
    act: action,
    s,
    src: p.sourceUrl ?? "",
  });
  return `${base}/api/mark-done?${params}`;
}

export interface NotifyItem {
  name: string;
  qty: number;
  price: number;
  amount: string;
  details?: string;
  isPromo?: boolean;
  productId?: string;
}

export interface NotifyPayload {
  orderId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;       // digits only, with or without 237 prefix
  paymentMethod: string;     // "MTN MoMo" | "Orange Money" | "Via WhatsApp" | etc.
  items: NotifyItem[];
  total: number;             // montant final (items + commission inclus)
  commission?: number;       // frais séparés affichés en ligne dédiée
  commissionLabel?: string;  // ex: "Frais de service UBA", défaut: "Frais de service"
  sourceUrl?: string;        // page d'origine (ex: /cart, /services/uba)
  campayReference?: string;
  /** "sell" = le client nous envoie des € PayPal · "buy" = le client paie en FCFA */
  flow?: "sell" | "buy";
  /** Compte PayPal du client (email, téléphone ou lien PayPal.me) */
  paypalId?: string;
  paypalIdFormat?: string;
  /** Montant en euros de l'opération PayPal */
  eurAmount?: number;
  /** Destination du versement FCFA (ex: "Orange Money · +237 6XX XX XX XX") */
  payoutTarget?: string;
  /** Email PayPal (destination de versement / info transaction). */
  paypalEmail?: string;
  /** Wallet crypto et réseau utilisés pour l'encaissement (achat) */
  cryptoWallet?: string;
  cryptoNetwork?: string;
  /** Devise saisie par le client. Le total reste en FCFA. */
  currency?: "XAF" | "USD";
  /** userId NextAuth (null en mode invité) */
  userId?: string | null;
  /** Opérateur réellement choisi dans la popup (mtn / orange), même si paymentMethod reste Crypto. */
  collectionOperator?: string;
  /** Montant service avant frais de retrait opérateur. */
  serviceTotal?: number;
  /** Frais de retrait / commission opérateur ajoutés au dépôt. */
  operatorFee?: number;
  operatorFeeLabel?: string;
  /** Montant exact à déposer (service + frais opérateur). */
  depositAmount?: number;
  /** URL publique de la capture, déjà envoyée avant la notification. */
  paymentProofUrl?: string;
  /* Clés de transaction spécifiques au service (bloc « Détails de la transaction »). */
  couponType?: string;
  couponValueEur?: number;
  couponCode?: string;
  payoutOperator?: string;
  payoutPhone?: string;
  cryptoQty?: number;
  rate?: number;
  cardMasked?: string;
  clientId?: string;
  beneficiaryName?: string;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toWaNumber(phone: string): string {
  return toWhatsAppNumber(phone);
}

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://shop.chreolempire.com").replace(/\/$/, "");

/** Remplace localhost et les chemins relatifs par l'URL publique du shop. */
function publicSourceUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const url = raw.startsWith("/") ? new URL(raw, SITE_URL) : new URL(raw);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (local || raw.startsWith("/")) return `${SITE_URL}${url.pathname}${url.search}`;
    return url.toString();
  } catch {
    return raw.startsWith("/") ? `${SITE_URL}${raw}` : raw;
  }
}

function detectOperator(p: NotifyPayload): "mtn" | "orange" | null {
  const hint = `${p.paymentMethod ?? ""} ${p.collectionOperator ?? ""}`.toLowerCase();
  if (hint.includes("mtn")) return "mtn";
  if (hint.includes("orange")) return "orange";
  return null;
}

function operatorFeeLabel(operator: "mtn" | "orange"): string {
  return operator === "mtn" ? "frais de retrait MTN (1,5%)" : "frais Orange Money (1%)";
}

/** Décaissement (payout) : rachat de coupon, vente PayPal, vente crypto… La boutique
 *  absorbe les frais opérateurs (MTN 1,5 % / Orange 1 %) : le client ne paie pas de frais. */
function isPayoutOrder(p: NotifyPayload): boolean {
  const summary = p.items.map((item) => item.name).join(", ");
  const order: { summary: string; details: { service?: string; sourceUrl?: string; flow?: string | null; is_payout_service?: boolean } | null } = {
    summary,
    details: {
      sourceUrl: p.sourceUrl ?? undefined,
      flow: p.flow ?? null,
    },
  };
  return isPayoutService(order);
}

function pricedTotal(p: NotifyPayload): NotifyPayload {
  if (p.flow === "sell") return { ...p, total: Math.round(Number(p.total) || 0) };
  const items = p.items.map((item) => ({
    ...item,
    qty: Math.max(1, Math.round(Number(item.qty) || 1)),
    price: authoritativeUnitPrice(item),
  }));
  const itemBase = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const posted = Math.round(Number(p.total) || 0);
  const postedCommission = Math.round(Number(p.commission) || 0);
  const operator = detectOperator(p);
  if (!operator || itemBase <= 0 && posted <= 0) {
    const total = posted > 0 ? posted : itemBase;
    return { ...p, items, total, serviceTotal: total, operatorFee: 0, depositAmount: total };
  }

  const label = operatorFeeLabel(operator);
  const feeOf = (amount: number) => collectionFee(amount, operator);
  if (isPayoutOrder(p)) {
    // Décaissement : la boutique absorbe les frais opérateurs (MTN 1,5 % / Orange 1 %).
    // Le montant à gérer / décaisser (coupon, vente PayPal, vente crypto…) ne fait
    // pas l'objet d'une retenue client : le client ne paie donc pas de frais.
    const amount = Math.max(0, Math.round(posted > 0 ? posted : itemBase));
    return {
      ...p,
      items,
      total: amount,
      serviceTotal: amount,
      operatorFee: 0,
      operatorFeeLabel: undefined,
      depositAmount: amount,
      commission: postedCommission > 0 ? postedCommission : undefined,
      commissionLabel: postedCommission > 0 ? p.commissionLabel : undefined,
    };
  }

  if (postedCommission > 0 && posted === itemBase + postedCommission && items.some((i) => /^échange momo/i.test(i.name))) {
    return {
      ...p,
      items,
      total: posted,
      serviceTotal: posted,
      operatorFee: 0,
      operatorFeeLabel: undefined,
      depositAmount: posted,
      commission: postedCommission,
      commissionLabel: p.commissionLabel || "Commission échange (1 %)",
    };
  }

  const candidates = [itemBase];
  if (postedCommission > 0 && postedCommission !== feeOf(itemBase)) candidates.push(itemBase + postedCommission);
  if (posted > 0) candidates.push(posted);

  let serviceTotal = posted > itemBase ? posted : (itemBase > 0 ? itemBase : posted);
  let operatorFee = feeOf(serviceTotal);
  let alreadyIncluded = false;
  for (const base of candidates) {
    if (base <= 0) continue;
    const fee = feeOf(base);
    if (fee > 0 && posted === base + fee) {
      serviceTotal = base;
      operatorFee = fee;
      alreadyIncluded = true;
      break;
    }
  }

  const depositAmount = alreadyIncluded ? posted : serviceTotal + operatorFee;
  const commissionIsOperator = postedCommission > 0 && postedCommission === operatorFee;
  return {
    ...p,
    items,
    total: depositAmount,
    serviceTotal,
    operatorFee,
    operatorFeeLabel: operatorFee > 0 ? label : undefined,
    depositAmount,
    commission: commissionIsOperator ? operatorFee : (postedCommission || undefined),
    commissionLabel: commissionIsOperator ? label : (postedCommission ? p.commissionLabel : undefined),
  };
}

function articleAmount(p: NotifyPayload): number {
  const serviceFee = p.commission && p.commission !== p.operatorFee ? p.commission : 0;
  if (typeof p.serviceTotal === "number") return Math.max(0, p.serviceTotal - serviceFee);
  const extra = p.operatorFee && p.operatorFee !== p.commission ? p.operatorFee : 0;
  return Math.max(0, p.total - (p.commission ?? 0) - extra);
}

function operatorFeeHtml(p: NotifyPayload): string {
  if (!p.operatorFee || p.operatorFee <= 0 || p.operatorFee === p.commission) return "";
  const label = p.operatorFeeLabel ?? "Frais opérateur";
  return `<tr style="background:#FFFBEB">
    <td style="padding:10px 20px;font-size:12px;color:#92400E;border-bottom:1px dashed #FDE68A">${esc(label)}</td>
    <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#EF4444;text-align:right;border-bottom:1px dashed #FDE68A">+ ${p.operatorFee.toLocaleString("fr-FR")} FCFA</td>
  </tr>`;
}

function formatDate(): string {
  return new Date().toLocaleString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
    timeZone: "Africa/Douala",
  });
}

function payColor(method: string): string {
  if (method.toLowerCase().includes("mtn"))    return "#F59E0B";
  if (method.toLowerCase().includes("orange")) return "#F97316";
  return "#22C55E";
}

// Retourne des <tr> à insérer directement dans le tableau de paiement,
// entre la ligne "Mode de paiement" et la ligne "TOTAL À RÉGLER".
function getMomoPaymentRows(method: string, total: number): string {
  const lower = method.toLowerCase();
  const isMtn    = lower.includes("mtn");
  const isOrange = lower.includes("orange");
  // On ne propose les deux operateurs (Orange + MTN) que si la methode n'est pas identifiee.
  // GIMAC, Crypto, PayPal, Iwopay ont leur propre section : ne pas leur forcer Orange/MTN.
  const isKnownAlt = lower.includes("gimac") || lower.includes("crypto") || lower.includes("paypal") || lower.includes("iwopay");
  const showBoth = !isMtn && !isOrange && !isKnownAlt;

  type Op = { icon: string; name: string; merchant: string; merchantName: string; ussd: string; color: string; qr?: string; qrCode?: string };
  const ops: Op[] = [];
  if (isMtn || showBoth) ops.push({
    icon: "🟡", name: "MTN Mobile Money", merchant: MTN_MONEY.phoneDisplay,
    merchantName: MTN_MONEY.accountName, color: "#F59E0B",
    ussd: `Dépôt sur ${MTN_MONEY.phoneDisplay}, majoré de 1,5 % (frais de retrait MTN Cameroun)`,
  });
  if (isOrange || showBoth) ops.push({
    icon: "🟠", name: "Orange Money", merchant: ORANGE_MONEY_COMMERCE.merchantCode,
    merchantName: ORANGE_MONEY_COMMERCE.merchantName, color: "#FF6600",
    ussd: `${ORANGE_MONEY_COMMERCE.ussd} puis code marchand ${ORANGE_MONEY_COMMERCE.merchantCode} (commission opérateur 1 %)`,
    qr: ORANGE_MONEY_COMMERCE.image,
    qrCode: ORANGE_MONEY_COMMERCE.qrCode,
  });

  const waProof = `https://wa.me/237697657734?text=${encodeURIComponent(`Bonjour, voici ma preuve de paiement — Montant : ${total.toLocaleString("fr-FR")} FCFA`)}`;

  return ops.map((op, idx) => `
  <tr>
    <td colspan="2" style="padding:0 20px ${idx === ops.length - 1 ? "4px" : "0"} 20px;background:#0A0A0A">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid ${op.color}55;border-radius:10px;margin:${idx === 0 ? "8px" : "6px"} 0 0;overflow:hidden">
        <tr><td style="padding:10px 14px;background:${op.color}18">
          <p style="margin:0;font-size:11px;font-weight:900;color:${op.color}">
            ${op.icon} PAYER VIA ${op.name.toUpperCase()}
          </p>
        </td></tr>
        <tr>
          <td style="padding:10px 14px">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="width:50%;vertical-align:top">
                  ${op.qr ? `<img src="${EMAIL_ASSET_BASE}${op.qr}" alt="QR code Orange Money ${op.qrCode}" width="140" style="display:block;width:140px;height:auto;border-radius:8px;border:1px solid #E5E7EB" /><p style="margin:6px 0 0;font-size:9px;color:#9CA3AF;text-align:center">Réf. QR ${op.qrCode}</p>` : ""}<p style="margin:0;font-size:9px;color:#9CA3AF;letter-spacing:1px">CODE MARCHAND</p>
                  <p style="margin:4px 0 2px;font-size:20px;font-weight:900;color:${op.color};letter-spacing:2px">${op.merchant}</p>
                  <p style="margin:0;font-size:10px;color:#6B7280">${op.merchantName}</p>
                </td>
                <td width="12"></td>
                <td style="vertical-align:top">
                  <p style="margin:0;font-size:9px;color:#9CA3AF;letter-spacing:1px">CODE USSD</p>
                  <p style="margin:4px 0 0;font-size:14px;font-weight:900;color:#FFFFFF;font-family:monospace;word-break:break-all">${op.ussd}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>`).join("") + `
  <tr>
    <td colspan="2" style="padding:10px 20px 12px;background:#0A0A0A;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de paiement via WhatsApp
      </a>
    </td>
  </tr>`;
}

// ── Crypto : wallet boutique + réseau (achat) ──────────────────────────────────

function getCryptoPaymentRows(p: NotifyPayload): string {
  const network = p.cryptoNetwork ?? "TRC20";
  const wallet  = p.cryptoWallet ?? "";
  const ref = p.orderId.slice(-8).toUpperCase();
  const waText = encodeURIComponent(
    `Bonjour, voici ma preuve de paiement crypto de ${p.total.toLocaleString("fr-FR")} FCFA — Réf #${ref}`,
  );
  const waProof = `https://wa.me/237697657734?text=${waText}`;
  return `
  <tr>
    <td colspan="2" style="padding:14px 20px 0;background:#0A0A0A">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #26A17D55;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#26A17D18">
          <p style="margin:0;font-size:11px;font-weight:900;color:#26A17B">
            ₿ PAYER VIA CRYPTO
          </p>
        </td></tr>
        <tr>
          <td style="padding:12px 14px;font-size:12px;color:#FFFFFF">
            Réseau : <strong style="color:#26A17B">${network}</strong><br>
            Wallet boutique (CHREOL EMPIRE) : <strong style="font-family:monospace;word-break:break-all">${wallet}</strong><br>
            <span style="color:#9CA3AF">Montant : <strong>${p.total.toLocaleString("fr-FR")} FCFA</strong> — vérifiez le réseau avant envoi.</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding:10px 20px 12px;background:#0A0A0A;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de paiement via WhatsApp
      </a>
    </td>
  </tr>`;
}

// ── Iwopay : bloc d’instructions dans l’email client ──────────────────────────

function getIwopayPaymentRows(p: NotifyPayload): string {
  const ref = p.orderId.slice(-8).toUpperCase();
  const waText = encodeURIComponent(
    `Bonjour, voici ma preuve de paiement Iwopay de ${p.total.toLocaleString("fr-FR")} FCFA — Réf #${ref}`,
  );
  const waProof = `https://wa.me/237697657734?text=${waText}`;
  return `
  <tr>
    <td colspan="2" style="padding:14px 20px 0;background:#0A0A0A">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #0EA5E955;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#0EA5E918">
          <p style="margin:0;font-size:11px;font-weight:900;color:#0EA5E9">
            💨 IWOPAY — ENCAISSEMENT MOBILE MONEY
          </p>
        </td></tr>
        <tr>
          <td style="padding:12px 14px;font-size:12px;color:#FFFFFF">
            <span style="color:#9CA3AF">Validez la demande de débit reçue sur votre téléphone (Orange Money / MTN MoMo).</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding:10px 20px 12px;background:#0A0A0A;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de paiement via WhatsApp
      </a>
    </td>
  </tr>`;
}

// ── GIMAC (Transfert CEMAC) : bloc d’instructions dans l’email client ───────────────

function getGimacPaymentRows(total: number, orderId: string): string {
  const ref = orderId.slice(-8).toUpperCase();
  const waText = encodeURIComponent(
    `Bonjour, voici ma preuve de transfert GIMAC de ${total.toLocaleString('fr-FR')} FCFA — Réf #${ref}`,
  );
  const waProof = `https://wa.me/237697657734?text=${waText}`;
  return `
  <tr>
    <td colspan="2" style="padding:14px 20px 0;background:#0A0A0A">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #006B3D55;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#006B3D18">
          <p style="margin:0;font-size:11px;font-weight:900;color:#00A65A">
            🏦 PAYER VIA GIMAC (TRANSFERT CEMAC)
          </p>
        </td></tr>
        <tr>
          <td style="padding:12px 14px;font-size:12px;color:#FFFFFF">
            Effectuez un virement interbancaire CEMAC via votre banque&nbsp;:<br>
            <strong style="color:#00A65A;font-size:14px">${MTN_MONEY.phoneDisplay}</strong><br>
            <span style="color:#9CA3AF">Titulaire&nbsp;: ${MTN_MONEY.accountName} &mdash; Réf&nbsp;: <strong>#${ref}</strong></span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding:10px 20px 12px;background:#0A0A0A;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de virement via WhatsApp
      </a>
    </td>
  </tr>`;
}

// ── Vente PayPal : instructions d’envoi (le client envoie des €) ──────────────

function getPaypalSellRows(p: NotifyPayload): string {
  const ref = p.orderId.slice(-8).toUpperCase();
  const eur = (p.eurAmount ?? 0).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const target = p.payoutTarget ?? p.paymentMethod;
  const account = CONTACT.paypalEmail;
  const waProof = `https://wa.me/237697657734?text=${encodeURIComponent(
    `Bonjour, voici la preuve de mon envoi PayPal de ${eur}€ — Réf #${ref}`,
  )}`;

  return `
  <tr>
    <td colspan="2" style="padding:14px 20px 0;background:#FFFFFF">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #00308755;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#00308718">
          <p style="margin:0;font-size:11px;font-weight:900;color:#003087">
            💶 ENVOYEZ ${eur}€ SUR NOTRE COMPTE PAYPAL
          </p>
        </td></tr>
        <tr>
          <td style="padding:12px 14px">
            <p style="margin:0;font-size:9px;color:#9CA3AF;letter-spacing:1px">COMPTE PAYPAL DESTINATAIRE</p>
            <p style="margin:4px 0 10px;font-size:16px;font-weight:900;color:#1F2937;word-break:break-all">${esc(account)}</p>
            <p style="margin:0;font-size:10px;color:#6B7280;letter-spacing:1px">MOTIF À INDIQUER</p>
            <p style="margin:4px 0 0;font-size:13px;font-weight:900;color:#003087;font-family:monospace">#${ref}</p>
            <p style="margin:10px 0 0;font-size:11px;color:#6B7280">
              Envoyez en «&nbsp;Proches et Familles&nbsp;» avec le motif <strong>#${ref}</strong>, puis gardez la capture de confirmation.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding:10px 20px 0;background:#FFFFFF">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #10B98155;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#10B98118">
          <p style="margin:0;font-size:11px;font-weight:900;color:#047857">
            💰 VOUS RECEVEZ ${p.total.toLocaleString("fr-FR")} FCFA
          </p>
        </td></tr>
        <tr>
          <td style="padding:10px 14px">
            <p style="margin:0;font-size:12px;color:#1F2937">
              Versement sur <strong>${esc(target)}</strong> dès validation de votre preuve.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding:12px 20px 10px;background:#FFFFFF;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de dépôt PayPal
      </a>
      <p style="margin:8px 0 0;font-size:11px;color:#6B7280">
        Votre paiement sera traité dès réception de cette preuve sur WhatsApp.
      </p>
    </td>
  </tr>`;
}

// ── Achat PayPal : instructions d'envoi au marchand + capture ────────────────

function getPaypalBuyRows(p: NotifyPayload): string {
  const ref = p.orderId.slice(-8).toUpperCase();
  const account = CONTACT.paypalEmail;

  return `
  <tr>
    <td colspan="2" style="padding:14px 20px 0;background:#FFFFFF">
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border:1.5px solid #00308755;border-radius:10px;overflow:hidden">
        <tr><td style="padding:10px 14px;background:#00308718">
          <p style="margin:0;font-size:11px;font-weight:900;color:#003087">
            💳 PAYER VIA PAYPAL
          </p>
        </td></tr>
        <tr>
          <td style="padding:12px 14px">
            <p style="margin:0;font-size:9px;color:#9CA3AF;letter-spacing:1px">ADRESSE PAYPAL DU MARCHAND</p>
            <p style="margin:4px 0 10px;font-size:16px;font-weight:900;color:#1F2937;word-break:break-all">${esc(account)}</p>
            <p style="margin:0;font-size:10px;color:#6B7280;letter-spacing:1px">MOTIF À INDIQUER</p>
            <p style="margin:4px 0 0;font-size:13px;font-weight:900;color:#003087;font-family:monospace">#${ref}</p>
            <p style="margin:10px 0 0;font-size:11px;color:#6B7280">
              Veuillez envoyer le montant exact de <strong>${p.total.toLocaleString("fr-FR")} FCFA</strong> à l'adresse PayPal suivante : <strong>${esc(account)}</strong>. Envoyez ensuite la capture d'écran.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

/** Bouton de preuve de paiement (achat PayPal : envoi au marchand + capture). */
function getPaypalBuyProofRows(p: NotifyPayload): string {
  const ref = p.orderId.slice(-8).toUpperCase();
  const waProof = `https://wa.me/237697657734?text=${encodeURIComponent(
    `Bonjour, voici ma preuve de paiement PayPal de ${p.total.toLocaleString("fr-FR")} FCFA — Réf #${ref}`,
  )}`;

  return `
  <tr>
    <td colspan="2" style="padding:12px 20px 10px;background:#FFFFFF;text-align:center">
      <a href="${waProof}"
        style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:9px 22px;border-radius:8px;font-weight:900;font-size:12px">
        📱 Envoyer la preuve de paiement
      </a>
      <p style="margin:8px 0 0;font-size:11px;color:#6B7280">
        Votre commande est traitée dès réception de la capture de paiement sur WhatsApp.
      </p>
    </td>
  </tr>`;
}

// ── Sélecteur strict des instructions de paiement (par mode) ──────────────────

// Retourne le bloc d’instructions correspondant EXACTEMENT au mode de paiement.
// Orange / MTN MoMo → bloc Mobile Money · PayPal → instructions d’envoi au marchand ·
// Crypto / GIMAC / Iwopay → leur propre bloc. Mode non reconnu → aucun bloc (zéro défaut).
function getPaymentRows(p: NotifyPayload): string {
  const lower = p.paymentMethod.toLowerCase();

  if (lower.includes("paypal")) return getPaypalBuyRows(p);
  if (lower.includes("gimac"))  return getGimacPaymentRows(p.total, p.orderId);
  if (lower.includes("crypto")) return getCryptoPaymentRows(p);
  if (lower.includes("iwopay")) return getIwopayPaymentRows(p);
  if (lower.includes("mtn"))    return getMomoPaymentRows(p.paymentMethod, p.total);
  if (lower.includes("orange")) return getMomoPaymentRows(p.paymentMethod, p.total);
  return "";
}

// ── Admin email ───────────────────────────────────────────────────────────────

function adminItemsHtml(items: NotifyItem[]): string {
  return items.map((item, i) => `
    <tr style="background:${i % 2 === 0 ? "#F9FAFB" : "#FFFFFF"}">
      <td style="padding:10px 14px;font-size:13px;color:#1F2937;border-bottom:1px solid #F3F4F6">
        <strong>${esc(item.name)}</strong>
        ${item.details ? `<br><span style="font-size:11px;color:#6B7280">${esc(item.details)}</span>` : ""}
      </td>
      <td style="padding:10px 14px;font-size:13px;color:#6B7280;text-align:center;border-bottom:1px solid #F3F4F6">${item.qty}</td>
      <td style="padding:10px 14px;font-size:13px;color:#6B7280;text-align:right;border-bottom:1px solid #F3F4F6">${esc(item.amount)}</td>
      <td style="padding:10px 14px;font-size:13px;font-weight:bold;color:#B45309;text-align:right;border-bottom:1px solid #F3F4F6">${(item.price * item.qty).toLocaleString("fr-FR")} FCFA</td>
    </tr>`).join("");
}

function buildAdminEmail(p: NotifyPayload, markDoneUrl: string, markCancelUrl: string): string {
  const ref    = p.orderId.slice(-8).toUpperCase();
  const date   = formatDate();
  const waNum  = toWaNumber(p.clientPhone);
  const waUrl  = `https://wa.me/${waNum}`;
  const pColor = payColor(p.paymentMethod);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nouvelle commande #${ref}</title></head>
<body style="margin:0;padding:0;background:#F3F4F6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:620px;margin:0 auto;padding:20px 12px">

  <!-- Header -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:linear-gradient(135deg,#78350F,#B45309);border-radius:12px 12px 0 0;padding:24px 32px">
      <p style="margin:0;font-size:11px;font-weight:900;letter-spacing:3px;color:#FDE68A">CHREOL EMPIRE</p>
      <h1 style="margin:8px 0 0;font-size:22px;color:#FEF3C7;font-weight:900">🛍️ Nouvelle commande</h1>
    </td></tr>
  </table>

  <!-- Action banner -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:#FEF3C7;padding:14px 32px;border-left:4px solid #F59E0B">
      <p style="margin:0;font-weight:900;color:#78350F;font-size:14px">⚡ TRAITEMENT REQUIS — 15 À 30 MIN</p>
      <p style="margin:4px 0 0;color:#92400E;font-size:13px">
        Contacter le client sur WhatsApp : <strong>+${waNum}</strong>
      </p>
    </td></tr>
  </table>

  <!-- Body -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:#FFFFFF;padding:32px;border-radius:0 0 12px 12px;box-shadow:0 2px 8px rgba(0,0,0,0.08)">

      <!-- Ref + Date -->
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;border-bottom:2px solid #F3F4F6;padding-bottom:16px">
        <tr>
          <td>
            <p style="margin:0;font-size:10px;color:#9CA3AF;font-weight:900;letter-spacing:1.5px">RÉFÉRENCE</p>
            <p style="margin:6px 0 0;font-size:26px;font-weight:900;color:#B45309">#${ref}</p>
          </td>
          <td style="text-align:right">
            <p style="margin:0;font-size:10px;color:#9CA3AF;font-weight:900;letter-spacing:1.5px">DATE</p>
            <p style="margin:6px 0 0;font-size:14px;font-weight:700;color:#1F2937">${date}</p>
          </td>
        </tr>
      </table>

      <!-- Client info -->
      <p style="margin:0 0 10px;font-size:10px;color:#9CA3AF;font-weight:900;letter-spacing:1.5px">INFORMATIONS CLIENT</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;margin-bottom:24px">
        <tr style="background:#F9FAFB">
          <td style="padding:10px 14px;font-size:12px;color:#6B7280;width:38%;border-bottom:1px solid #F3F4F6">Nom &amp; Prénom</td>
          <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#1F2937;border-bottom:1px solid #F3F4F6">${esc(p.clientName)}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;font-size:12px;color:#6B7280;border-bottom:1px solid #F3F4F6">Email</td>
          <td style="padding:10px 14px;font-size:13px;color:#1F2937;border-bottom:1px solid #F3F4F6">${esc(p.clientEmail)}</td>
        </tr>
        <tr style="background:#F9FAFB">
          <td style="padding:10px 14px;font-size:12px;color:#6B7280;border-bottom:1px solid #F3F4F6">WhatsApp</td>
          <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#1F2937;border-bottom:1px solid #F3F4F6">+${waNum}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;font-size:12px;color:#6B7280">Mode de paiement</td>
          <td style="padding:10px 14px;font-size:14px;font-weight:900;color:${pColor}">${esc(p.paymentMethod)}</td>
        </tr>
      </table>

      <!-- Items -->
      <p style="margin:0 0 10px;font-size:10px;color:#9CA3AF;font-weight:900;letter-spacing:1.5px">DÉTAIL DE LA COMMANDE</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;margin-bottom:24px">
        <thead>
          <tr style="background:#F3F4F6">
            <th style="padding:10px 14px;font-size:11px;color:#6B7280;text-align:left;font-weight:700">ARTICLE</th>
            <th style="padding:10px 14px;font-size:11px;color:#6B7280;text-align:center;font-weight:700">QTÉ</th>
            <th style="padding:10px 14px;font-size:11px;color:#6B7280;text-align:right;font-weight:700">VALEUR</th>
            <th style="padding:10px 14px;font-size:11px;color:#6B7280;text-align:right;font-weight:700">SOUS-TOTAL</th>
          </tr>
        </thead>
        <tbody>
          ${adminItemsHtml(p.items)}
        </tbody>
      </table>

      <!-- Total avec commission optionnelle -->
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#FFFBEB;border:2px solid #FCD34D;border-radius:10px;margin-bottom:24px">
        ${p.commission ? `
        <tr>
          <td style="padding:12px 20px;font-size:13px;color:#92400E;border-bottom:1px dashed #FCD34D">Montant articles</td>
          <td style="padding:12px 20px;font-size:13px;font-weight:700;color:#B45309;text-align:right;white-space:nowrap;border-bottom:1px dashed #FCD34D">${articleAmount(p).toLocaleString("fr-FR")} FCFA</td>
        </tr>
        <tr>
          <td style="padding:12px 20px;font-size:13px;color:#92400E;border-bottom:1px dashed #FCD34D">${esc(p.commissionLabel ?? "Frais de service")}</td>
          <td style="padding:12px 20px;font-size:13px;font-weight:700;color:#EF4444;text-align:right;white-space:nowrap;border-bottom:1px dashed #FCD34D">+ ${p.commission.toLocaleString("fr-FR")} FCFA</td>
        </tr>
        ${operatorFeeHtml(p)}` : `${operatorFeeHtml(p)}`}
        <tr>
          <td style="padding:18px 20px;font-size:14px;font-weight:900;color:#78350F">
            ${p.flow === "sell" ? "FCFA À VERSER AU CLIENT" : "MONTANT À PERCEVOIR DU CLIENT"}
          </td>
          <td style="padding:18px 20px;font-size:28px;font-weight:900;color:#B45309;text-align:right;white-space:nowrap">
            ${p.total.toLocaleString("fr-FR")} FCFA${p.commission ? `<div style="font-size:12px;font-weight:700;color:#92400E;margin-top:4px">dont ${esc(p.commissionLabel ?? "frais")} : ${p.commission.toLocaleString("fr-FR")} FCFA</div>` : ""}
          </td>
        </tr>
      </table>

      ${p.flow === "sell" ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">Le client doit envoyer <strong>${(p.eurAmount ?? 0).toFixed(2)}€</strong> sur <strong>${esc(CONTACT.paypalEmail)}</strong>, motif <strong>#${ref}</strong>, en « Proches et Familles ». Versement FCFA : ${esc(p.payoutTarget ?? p.paymentMethod)}.</p>` : ""}
      ${p.flow === "buy" && p.paymentMethod.toLowerCase().includes("orange") ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">Encaissement Orange Money — marchand <strong>${ORANGE_MONEY_COMMERCE.merchantCode}</strong> (${esc(ORANGE_MONEY_COMMERCE.merchantName)}), USSD ${ORANGE_MONEY_COMMERCE.ussd}. Commission opérateur 1&nbsp;% incluse dans le total quand elle est indiquée. Compte PayPal du client : <strong>${esc(p.paypalId ?? "—")}</strong>.</p>` : ""}
      ${p.flow === "buy" && p.paymentMethod.toLowerCase().includes("mtn") ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">Encaissement MTN MoMo — numéro de dépôt <strong>${MTN_MONEY.phoneDisplay}</strong> (${esc(MTN_MONEY.accountName)}). Compte PayPal du client : <strong>${esc(p.paypalId ?? "—")}</strong>.</p>` : ""}
      ${p.flow === "buy" && p.paymentMethod.toLowerCase().includes("gimac") ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">GIMAC — transfert CEMAC vers le Cameroun : destinataire <strong>${MTN_MONEY.phoneDisplay}</strong> (${esc(MTN_MONEY.accountName)}). Réf. commande : <strong>#${ref}</strong>.</p>` : ""}
      ${p.flow === "buy" && p.paymentMethod.toLowerCase().includes("crypto") ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">Crypto — wallet <strong>${esc(p.cryptoWallet ?? "")}</strong> réseau <strong>${esc(p.cryptoNetwork ?? "TRC20")}</strong>. Montant : <strong>${p.total.toLocaleString("fr-FR")} FCFA</strong>.</p>` : ""}
      ${p.flow === "buy" && p.paymentMethod.toLowerCase().includes("paypal") ? `<p style="font-size:13px;color:#1F2937;margin:0 0 16px">Paiement PayPal — envoyer <strong>${p.total.toLocaleString("fr-FR")} FCFA</strong> à l'adresse <strong>${esc(CONTACT.paypalEmail)}</strong>, motif <strong>#${ref}</strong>. Envoyez ensuite la capture d'écran.</p>` : ""}
      ${p.campayReference ? `<p style="font-size:12px;color:#9CA3AF;margin-bottom:16px">Réf. Campay : <code>${esc(p.campayReference)}</code></p>` : ""}

      <!-- Source URL -->
      ${p.sourceUrl ? `
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px">
        <tr><td style="background:#F3F4F6;border-radius:8px;padding:10px 14px">
          <p style="margin:0;font-size:11px;color:#9CA3AF;font-weight:700;letter-spacing:1px">SOURCE DE LA COMMANDE</p>
          <a href="${esc(p.sourceUrl)}" style="font-size:13px;color:#B45309;text-decoration:none;font-weight:700">${esc(p.sourceUrl)}</a>
        </td></tr>
      </table>` : ""}

      <!-- WA Button -->
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:12px">
        <tr><td style="text-align:center">
          <a href="${waUrl}" style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:16px 32px;border-radius:10px;font-weight:900;font-size:15px">
            💬 Ouvrir WhatsApp avec le client
          </a>
        </td></tr>
      </table>

      <!-- Mark Done / Cancel Buttons -->
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="padding-right:6px;text-align:center">
            <a href="${markDoneUrl}" style="display:inline-block;background:#059669;color:#FFFFFF;text-decoration:none;padding:14px 20px;border-radius:10px;font-weight:900;font-size:13px;width:100%;box-sizing:border-box">
              ✅ Commande traitée
            </a>
          </td>
          <td style="padding-left:6px;text-align:center">
            <a href="${markCancelUrl}" style="display:inline-block;background:#DC2626;color:#FFFFFF;text-decoration:none;padding:14px 20px;border-radius:10px;font-weight:900;font-size:13px;width:100%;box-sizing:border-box">
              ❌ Annuler (60 min)
            </a>
          </td>
        </tr>
        <tr><td colspan="2" style="text-align:center;padding-top:6px">
          <p style="margin:0;font-size:11px;color:#9CA3AF">Le bouton Annuler expire 60 min après réception de cet email</p>
        </td></tr>
      </table>

    </td></tr>
  </table>

  <p style="text-align:center;font-size:11px;color:#9CA3AF;margin-top:16px">
    Chreol Empire · Cameroun · contact@chreolempire.com
  </p>
</div>
</body></html>`;
}

// ── Client email ──────────────────────────────────────────────────────────────

function clientItemsHtml(items: NotifyItem[]): string {
  return items.map((item, i) => `
    <tr style="background:${i % 2 === 0 ? "#F9FAFB" : "#FFFFFF"}">
      <td style="padding:10px 14px;border-bottom:1px solid #F3F4F6">
        <p style="margin:0;font-size:13px;font-weight:700;color:#1F2937">${esc(item.name)}</p>
        ${item.details ? `<p style="margin:2px 0 0;font-size:11px;color:#6B7280">${esc(item.details)}</p>` : ""}
        <p style="margin:2px 0 0;font-size:12px;color:#9CA3AF">${esc(item.amount)} × ${item.qty}</p>
      </td>
      <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#B45309;text-align:right;white-space:nowrap;border-bottom:1px solid #F3F4F6">
        ${(item.price * item.qty).toLocaleString("fr-FR")} FCFA
      </td>
    </tr>`).join("");
}

function buildClientEmail(p: NotifyPayload): string {
  const ref    = p.orderId.slice(-8).toUpperCase();
  const pColor = payColor(p.paymentMethod);
  const year   = new Date().getFullYear();
  const waNum  = "237697657734";
  // Vente = le client nous envoie des € PayPal puis reçoit des FCFA.
  // Achat = le client règle en FCFA via Mobile Money puis reçoit des €.
  const isSell = p.flow === "sell";
  const eurLabel = (p.eurAmount ?? 0).toLocaleString("fr-FR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const payoutTarget = p.payoutTarget ?? p.paymentMethod;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Commande confirmée #${ref}</title></head>
<body style="margin:0;padding:0;background:#F3F4F6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:620px;margin:0 auto;padding:20px 12px">

  <!-- Header -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:#0A0A0A;border-radius:12px 12px 0 0;padding:20px 32px;text-align:center">
      <img src="https://shop.chreolempire.com/assets/Logo_Chreol_Empire_revue-removebg-preview.png"
        alt="Chreol Empire" width="52" height="52"
        style="border-radius:12px;margin-bottom:8px;display:block;margin-left:auto;margin-right:auto" />
      <p style="margin:0;font-size:22px;font-weight:900;letter-spacing:-0.5px">
        <span style="color:#DAA520">Chreol</span><span style="color:#FFFFFF">Empire</span>
      </p>
      <p style="margin:4px 0 0;font-size:11px;color:#6B7280;letter-spacing:0.5px">Le monde digital, à portée de Mobile Money</p>
    </td></tr>
  </table>

  <!-- Status banner -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:linear-gradient(135deg,#065F46,#047857);padding:20px 32px;text-align:center">
      <p style="margin:0;font-size:28px">✅</p>
      <p style="margin:6px 0 0;font-weight:900;color:#FFFFFF;font-size:18px">${isSell ? "Demande de vente enregistrée !" : "Commande enregistrée !"}</p>
      <p style="margin:6px 0 0;color:#A7F3D0;font-size:13px">
        ${isSell
          ? `Bonjour <strong>${esc(p.clientName)}</strong>, il ne vous reste plus qu'à envoyer votre solde PayPal.`
          : `Bonjour <strong>${esc(p.clientName)}</strong>, nous avons bien reçu votre commande.`}
      </p>
      <p style="margin:12px 0 0;display:inline-block;background:rgba(255,255,255,0.15);border:1px solid rgba(255,255,255,0.3);color:#FFFFFF;font-size:11px;font-weight:900;padding:4px 14px;border-radius:20px;letter-spacing:1px">
        ⏳ EN COURS DE TRAITEMENT
      </p>
    </td></tr>
  </table>

  <!-- Body -->
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="background:#FFFFFF;padding:28px 32px;border-radius:0 0 12px 12px;box-shadow:0 2px 8px rgba(0,0,0,0.08)">

      <!-- Ref + status row -->
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px">
        <tr>
          <td style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px;padding:16px 20px;text-align:center">
            <p style="margin:0;font-size:10px;color:#92400E;font-weight:900;letter-spacing:2px">RÉFÉRENCE COMMANDE</p>
            <p style="margin:6px 0;font-size:30px;font-weight:900;color:#B45309;letter-spacing:4px">#${ref}</p>
            <p style="margin:0;font-size:11px;color:#78350F">Mentionnez cette référence pour tout suivi</p>
          </td>
          <td width="12"></td>
          <td style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px;padding:16px 20px;text-align:center">
            <p style="margin:0;font-size:10px;color:#065F46;font-weight:900;letter-spacing:2px">STATUT</p>
            <p style="margin:8px 0 4px;font-size:22px">⏳</p>
            <p style="margin:0;font-size:12px;font-weight:900;color:#047857">En traitement</p>
            <p style="margin:4px 0 0;font-size:10px;color:#6B7280">Réponse sous 15–30 min</p>
          </td>
        </tr>
      </table>

      <!-- Items -->
      <p style="margin:0 0 10px;font-size:10px;color:#9CA3AF;font-weight:900;letter-spacing:1.5px">RÉCAPITULATIF DE LA COMMANDE</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:10px;overflow:hidden;margin-bottom:20px">
        <thead>
          <tr style="background:#F9FAFB">
            <th style="padding:10px 14px;font-size:10px;color:#6B7280;font-weight:900;letter-spacing:1px;text-align:left">ARTICLE</th>
            <th style="padding:10px 14px;font-size:10px;color:#6B7280;font-weight:900;letter-spacing:1px;text-align:right">MONTANT</th>
          </tr>
        </thead>
        <tbody>${clientItemsHtml(p.items)}</tbody>
      </table>

      <!-- Total + Payment + USSD intégré -->
      <table width="100%" cellpadding="0" cellspacing="0" style="border:2px solid #FCD34D;border-radius:10px;margin-bottom:24px;overflow:hidden">
        <tr style="background:#FFFBEB">
          <td style="padding:11px 20px;font-size:13px;color:#92400E;border-bottom:1px dashed #FDE68A">${isSell ? "Envoi PayPal" : "Mode de paiement"}</td>
          <td style="padding:11px 20px;font-size:13px;font-weight:900;color:${isSell ? "#003087" : pColor};text-align:right;border-bottom:1px dashed #FDE68A">${isSell ? `${eurLabel}€ · PayPal` : esc(p.paymentMethod)}</td>
        </tr>
        ${isSell && p.paypalId ? `
        <tr style="background:#FFFBEB">
          <td style="padding:10px 20px;font-size:12px;color:#92400E;border-bottom:1px dashed #FDE68A">Compte PayPal client</td>
          <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#B45309;text-align:right;border-bottom:1px dashed #FDE68A;word-break:break-all">${esc(p.paypalId)}</td>
        </tr>` : ""}
        ${isSell ? getPaypalSellRows(p) : getPaymentRows(p)}
        ${!isSell && p.commission ? `
        <tr style="background:#FFFBEB">
          <td style="padding:10px 20px;font-size:12px;color:#92400E;border-bottom:1px dashed #FDE68A">Montant articles</td>
          <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#B45309;text-align:right;border-bottom:1px dashed #FDE68A">${articleAmount(p).toLocaleString("fr-FR")} FCFA</td>
        </tr>
        <tr style="background:#FFFBEB">
          <td style="padding:10px 20px;font-size:12px;color:#92400E;border-bottom:1px dashed #FDE68A">${esc(p.commissionLabel ?? "Frais de service")}</td>
          <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#EF4444;text-align:right;border-bottom:1px dashed #FDE68A">+ ${p.commission.toLocaleString("fr-FR")} FCFA</td>
        </tr>
        ${operatorFeeHtml(p)}` : `${operatorFeeHtml(p)}`}
        <tr style="background:#FFFBEB">
          <td style="padding:14px 20px;font-size:14px;font-weight:900;color:#78350F">${isSell ? "MONTANT QUE VOUS RECEVEZ" : "TOTAL À RÉGLER"}</td>
          <td style="padding:14px 20px;font-size:24px;font-weight:900;color:#B45309;text-align:right;white-space:nowrap">${p.total.toLocaleString("fr-FR")} FCFA${p.commission ? `<div style="font-size:12px;font-weight:700;color:#92400E;margin-top:4px">dont ${esc(p.commissionLabel ?? "frais")} : ${p.commission.toLocaleString("fr-FR")} FCFA</div>` : ""}</td>
        </tr>
        ${!isSell && p.paymentMethod.toLowerCase().includes("paypal") ? getPaypalBuyProofRows(p) : ""}
        ${psnInstructionRow(p)}
      </table>

      <!-- Source URL -->
      ${p.sourceUrl ? `
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:16px">
        <tr><td style="padding:10px 16px">
          <p style="margin:0;font-size:10px;color:#64748B;font-weight:900;letter-spacing:1px">SOURCE DE LA COMMANDE</p>
          <a href="${esc(p.sourceUrl)}" style="font-size:13px;color:#B45309;text-decoration:none;font-weight:700">${esc(p.sourceUrl)}</a>
        </td></tr>
      </table>` : ""}

      <!-- Coordonnées client -->
      ${p.clientPhone ? `
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:16px">
        <tr><td style="padding:10px 16px">
          <p style="margin:0;font-size:10px;color:#64748B;font-weight:900;letter-spacing:1px">CONTACT CLIENT</p>
          <p style="margin:4px 0 0;font-size:13px;color:#1F2937">📱 <strong>+${toWaNumber(p.clientPhone)}</strong></p>
        </td></tr>
      </table>` : ""}

      <!-- Canal de commande -->
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;margin-bottom:16px">
        <tr>
          <td style="padding:10px 16px;font-size:12px;color:#64748B">Canal de commande</td>
          <td style="padding:10px 16px;font-size:12px;font-weight:900;color:#25D366;text-align:right">💬 Via WhatsApp</td>
        </tr>
      </table>

      <!-- Steps -->
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:20px;margin-bottom:20px">
        <tr><td>
          <p style="margin:0 0 16px;font-size:10px;color:#64748B;font-weight:900;letter-spacing:1.5px">CE QUI SE PASSE MAINTENANT</p>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td width="36" valign="top">
                <div style="width:28px;height:28px;border-radius:50%;background:#10B981;color:#FFFFFF;text-align:center;line-height:28px;font-weight:900;font-size:12px">✓</div>
              </td>
              <td style="padding-left:12px;padding-bottom:14px">
                <p style="margin:0;font-size:13px;font-weight:700;color:#1F2937">${isSell ? "Demande reçue" : "Commande reçue"}</p>
                <p style="margin:2px 0 0;font-size:12px;color:#6B7280">Votre ${isSell ? "demande" : "commande"} #${ref} est enregistrée</p>
              </td>
            </tr>
            <tr>
              <td width="36" valign="top">
                <div style="width:28px;height:28px;border-radius:50%;background:#F59E0B;color:#FFFFFF;text-align:center;line-height:28px;font-weight:900;font-size:12px">2</div>
              </td>
              <td style="padding-left:12px;padding-bottom:14px">
                <p style="margin:0;font-size:13px;font-weight:700;color:#1F2937">${isSell ? `Envoyez ${eurLabel}€ par PayPal` : "Contact WhatsApp sous 15–30 min ⏳"}</p>
                <p style="margin:2px 0 0;font-size:12px;color:#6B7280">${isSell ? "Puis transmettez la preuve de dépôt sur WhatsApp" : "Un agent vous écrit pour confirmer le paiement"}</p>
              </td>
            </tr>
            <tr>
              <td width="36" valign="top">
                <div style="width:28px;height:28px;border-radius:50%;background:#94A3B8;color:#FFFFFF;text-align:center;line-height:28px;font-weight:900;font-size:12px">3</div>
              </td>
              <td style="padding-left:12px">
                <p style="margin:0;font-size:13px;font-weight:700;color:#94A3B8">${isSell ? "Versement de vos FCFA" : "Livraison instantanée après paiement"}</p>
                <p style="margin:2px 0 0;font-size:12px;color:#CBD5E1">${isSell ? `${p.total.toLocaleString("fr-FR")} FCFA sur ${esc(payoutTarget)} après validation` : "Vous recevrez un email de confirmation de livraison"}</p>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>

      <!-- Guarantees -->
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px">
        <tr>
          <td style="padding:8px 12px;background:#FFF7ED;border-radius:8px;text-align:center;width:32%">
            <p style="margin:0;font-size:18px">✅</p>
            <p style="margin:4px 0 0;font-size:10px;font-weight:700;color:#92400E">Codes authentiques</p>
          </td>
          <td width="8"></td>
          <td style="padding:8px 12px;background:#FFF7ED;border-radius:8px;text-align:center;width:32%">
            <p style="margin:0;font-size:18px">⚡</p>
            <p style="margin:4px 0 0;font-size:10px;font-weight:700;color:#92400E">15–30 min</p>
          </td>
          <td width="8"></td>
          <td style="padding:8px 12px;background:#FFF7ED;border-radius:8px;text-align:center;width:32%">
            <p style="margin:0;font-size:18px">🔒</p>
            <p style="margin:4px 0 0;font-size:10px;font-weight:700;color:#92400E">0% frais cachés</p>
          </td>
        </tr>
      </table>

      <!-- Support -->
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#F0FDF4;border:1px solid #BBF7D0;border-radius:10px">
        <tr><td style="padding:16px;text-align:center">
          <p style="margin:0 0 10px;font-size:13px;color:#065F46;font-weight:700">Des questions ? Notre équipe est disponible 7j/7, 7h–23h</p>
          <a href="https://wa.me/${waNum}" style="display:inline-block;background:#25D366;color:#FFFFFF;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:900;font-size:14px">
            💬 Contacter le support WhatsApp
          </a>
        </td></tr>
      </table>

      <!-- Google Review -->
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px">
        <tr><td style="padding:16px;text-align:center">
          <p style="margin:0 0 4px;font-size:13px;font-weight:900;color:#92400E">Votre avis compte énormément pour nous 🙏</p>
          <p style="margin:0 0 12px;font-size:12px;color:#78350F">Si vous êtes satisfait, laissez-nous un avis Google — ça prend 30 secondes !</p>
          <a href="https://g.page/r/CQaaC7b5Jbg_EAE/review" style="display:inline-block;background:#EA4335;color:#FFFFFF;text-decoration:none;padding:10px 24px;border-radius:8px;font-weight:900;font-size:13px">
            ⭐ Laisser un avis Google
          </a>
        </td></tr>
      </table>

      <!-- Footer -->
      <p style="margin:24px 0 0;text-align:center;font-size:11px;color:#9CA3AF">
        © ${year} Chreol Empire · Vallée 3, Boutiques Deido, Douala – Cameroun<br>
        0% frais cachés · Livraison express 15–30 min ·
        <a href="https://shop.chreolempire.com" target="_blank" rel="noopener noreferrer" style="color:#B45309;text-decoration:none;">chreolempire.com</a>
      </p>
      <p style="margin:6px 0 0;text-align:center;font-size:10px;color:#D1D5DB">
        Cet email a été envoyé suite à votre commande sur
        <a href="https://shop.chreolempire.com" target="_blank" rel="noopener noreferrer" style="color:#9CA3AF;">chreolempire.com</a>
      </p>

    </td></tr>
  </table>
</div>
</body></html>`;
}

function isPsnOrder(p: NotifyPayload): boolean {
  if (p.paymentMethod.toLowerCase().includes("psn")) return true;
  return p.items.some(item => /psn|playstation/i.test(`${item.name} ${item.details ?? ""}`));
}

function psnInstructionRow(p: NotifyPayload): string {
  if (!isPsnOrder(p)) return "";
  return `
        <tr style="background:#FFFBEB">
          <td colspan="2" style="padding:12px 20px;font-size:12px;color:#1F2937">
            🎮 PSN : le code PlayStation est envoyé par email après confirmation du paiement, pour la région indiquée sur la carte.
          </td>
        </tr>`;
}

function paymentTelegramLines(p: NotifyPayload): string[] {
  const lower = p.paymentMethod.trim().toLowerCase();
  const ref = p.orderId.slice(-8).toUpperCase();
  const lines: string[] = [];
  if (lower.includes("paypal") && p.flow !== "sell") {
    lines.push(`💳 PayPal : envoyez <b>${p.total.toLocaleString("fr-FR")} FCFA</b> à <code>${esc(CONTACT.paypalEmail)}</code>, motif <code>#${ref}</code>`);
  }
  if (lower.includes("orange")) {
    lines.push(`🟠 Orange Money — marchand <code>${ORANGE_MONEY_COMMERCE.merchantCode}</code> (${esc(ORANGE_MONEY_COMMERCE.merchantName)})`);
  }
  if (lower.includes("mtn")) {
    lines.push(`🟡 MTN MoMo — dépôt <code>${esc(MTN_MONEY.phoneDisplay)}</code> (${esc(MTN_MONEY.accountName)})`);
  }
  if (lower.includes("gimac")) {
    lines.push(`🏦 GIMAC — destinataire <code>${esc(MTN_MONEY.phoneDisplay)}</code> — ${esc(MTN_MONEY.accountName)}`);
  }
  if (lower.includes("crypto")) {
    lines.push(`₿ Crypto — wallet <code>${esc(p.cryptoWallet ?? "")}</code>${p.cryptoNetwork ? ` réseau <code>${esc(p.cryptoNetwork)}</code>` : ""}`);
  }
  if (isPsnOrder(p)) {
    lines.push("🎮 PSN : le code PlayStation est envoyé par email après confirmation du paiement, pour la région indiquée sur la carte.");
  }
  return lines;
}

// ── Telegram notification ─────────────────────────────────────────────────────

function buildTelegramMsg(p: NotifyPayload): string {
  const ref    = p.orderId.slice(-8).toUpperCase();
  const waNum  = toWaNumber(p.clientPhone);
  const pIcon  = p.paymentMethod.toLowerCase().includes("mtn")    ? "🟡"
               : p.paymentMethod.toLowerCase().includes("orange") ? "🟠"
               : p.paymentMethod.toLowerCase().includes("gimac")  ? "🏦"
               : p.paymentMethod.toLowerCase().includes("crypto") ? "₿"
               : p.paymentMethod.toLowerCase().includes("paypal") ? "💳"
               : "💬";

  const itemLines = p.items.map(item => {
    const sub  = (item.price * item.qty).toLocaleString("fr-FR");
    const line = `• <b>${esc(item.name)}</b> ×${item.qty} = ${sub} FCFA`;
    return item.details ? `${line}\n  <i>${esc(item.details)}</i>` : line;
  }).join("\n");

  const lines = [
    `🛍️ <b>NOUVELLE COMMANDE #${ref}</b>`,
    p.flow === "sell" ? `💸 <b>VENTE PAYPAL</b> — le client envoie <b>${(p.eurAmount ?? 0).toFixed(2)}€</b> sur <code>${esc(CONTACT.paypalEmail)}</code>` : "",
    ``,
    `👤 <b>${esc(p.clientName)}</b>`,
    `📧 ${esc(p.clientEmail)}`,
    `📱 +${waNum}`,
    `${pIcon} <b>${esc(p.paymentMethod)}</b>`,
    p.paypalId ? `💳 Compte PayPal client : <code>${esc(p.paypalId)}</code>` : "",
    p.flow === "sell" ? `💰 Versement FCFA : ${esc(p.payoutTarget ?? p.paymentMethod)}` : "",
    p.flow === "sell" ? `💶 Le client envoie en « Proches et Familles », motif <code>#${ref}</code>` : "",
    ``,
    `📦 <b>Commande :</b>`,
    itemLines,
    ``,
    `💰 <b>${isPayoutOrder(p) || p.flow === "sell" ? "À RECEVOIR" : "MONTANT À ENCAISSER"} : ${p.total.toLocaleString("fr-FR")} FCFA</b>`,
    !isPayoutOrder(p) && p.operatorFee ? `💳 Dont ${esc(p.operatorFeeLabel ?? "frais opérateur")} : ${p.operatorFee.toLocaleString("fr-FR")} FCFA` : "",
    p.commission && p.commission !== p.operatorFee ? `🧾 dont ${esc(p.commissionLabel ?? "frais de service")} : ${p.commission.toLocaleString("fr-FR")} FCFA` : "",
    ...paymentTelegramLines(p),
    p.campayReference ? `🔑 Réf. Campay : <code>${esc(p.campayReference)}</code>` : "",
    ``,
    p.sourceUrl && /^https?:\/\//i.test(p.sourceUrl)
      ? `<a href="${esc(p.sourceUrl)}">🌐 Voir la page source</a>`
      : "",
    `<a href="https://wa.me/${waNum}">💬 Ouvrir WhatsApp client</a>`,
  ];
  return lines.filter(l => l !== undefined && l !== "").join("\n");
}

async function sendTelegram(p: NotifyPayload, markDoneUrl: string, markCancelUrl: string): Promise<number> {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error("[notify-order] Telegram non connecté : TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID manquant");
    return 0;
  }

  try {
    console.log("[notify-order] Tentative d'envoi Telegram...", { ref: p.orderId.slice(-8).toUpperCase(), chatId });
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: buildTelegramMsg(p),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "💬 WhatsApp client", url: `https://wa.me/${toWaNumber(p.clientPhone)}` },
              { text: "✅ Traité", url: markDoneUrl },
            ],
            [
              { text: "❌ Annuler (60 min)", url: markCancelUrl },
            ],
          ],
        },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(`[notify-order] Erreur Telegram (${res.status}):`, errBody.slice(0, 500));
    }
    return res.status;
  } catch (error) {
    console.error("[notify-order] Tentative d'envoi Telegram échouée (exception):", error);
    return 500;
  }
}

// ── Supabase order save ───────────────────────────────────────────────────────

async function saveOrderToSupabase(p: NotifyPayload): Promise<boolean> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.SUPABASE_SERVICE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || "";
  if (!url || !key) {
    console.error("[notify-order] Supabase non configuré (URL ou clé manquante)");
    return false;
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SERVICE_KEY) {
    console.warn("[notify-order] SUPABASE_SERVICE_ROLE_KEY absente, insertion avec clé anon (RLS actif).");
  }

  const summary = p.items.map(i => `${i.name} ×${i.qty}`).join(", ");
  const service = p.sourceUrl?.split("/").filter(Boolean).pop() ?? "whatsapp";
  const normalizedEmail = p.clientEmail.toLowerCase().trim();
  const validUserId = typeof p.userId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.userId.trim())
    ? p.userId.trim()
    : null;
  const roundedTotal = Math.round(Number(p.total) || 0);

  const payoutOrder = p.flow === "sell" || isPayoutOrder(p);
  // En mode décaissement (SELL), on n'enregistre JAMAIS les coordonnées d'encaissement
  // du site (Code Marchand Orange, numéro de dépôt MTN) : on conserve uniquement les
  // coordonnées de réception du client à créditer.
  const paymentDetails = payoutOrder
    ? {}
    : paymentDetailsFor(p.collectionOperator || p.paymentMethod, p);
  const payoutDetails = payoutOrder
    ? {
        operator: p.payoutOperator || p.paymentMethod,
        destination: p.payoutPhone || p.cryptoWallet || p.payoutTarget || p.clientPhone,
        beneficiary: p.beneficiaryName || p.clientName,
      }
    : null;
  // Clés de transaction spécifiques au service (affichées dans le bloc « Détails »).
  const detailsExtra: Record<string, unknown> = {};
  if (p.couponType) detailsExtra.coupon_type = p.couponType;
  if (p.couponValueEur !== undefined && p.couponValueEur !== null) detailsExtra.coupon_value_eur = p.couponValueEur;
  if (p.couponCode) detailsExtra.coupon_code = p.couponCode;
  if (p.payoutOperator || payoutOrder) detailsExtra.payout_operator = p.payoutOperator || p.paymentMethod;
  if (p.payoutPhone || payoutOrder) detailsExtra.payout_phone = p.payoutPhone || (p.flow === "sell" ? p.cryptoWallet : "") || p.clientPhone;
  if (p.cryptoQty !== undefined && p.cryptoQty !== null) detailsExtra.crypto_qty = p.cryptoQty;
  if (p.rate !== undefined && p.rate !== null) detailsExtra.rate = p.rate;
  if (p.cardMasked) detailsExtra.card_masked = p.cardMasked;
  if (p.clientId) detailsExtra.client_id = p.clientId;
  if (p.beneficiaryName || payoutOrder) detailsExtra.beneficiary_name = p.beneficiaryName || p.clientName;
  if (p.paypalEmail) detailsExtra.paypal_email = p.paypalEmail;
  if (p.paypalId) detailsExtra.paypalId = p.paypalId;
  if (p.paypalIdFormat) detailsExtra.paypalIdFormat = p.paypalIdFormat;
  if (p.eurAmount !== undefined && p.eurAmount !== null) detailsExtra.eurAmount = p.eurAmount;
  if (payoutDetails) detailsExtra.payout_details = payoutDetails;
  try {
    console.log("[notify-order] Sauvegarde commande Supabase...", {
      orderId: p.orderId,
      service,
      paymentMethod: p.paymentMethod,
      total: roundedTotal,
      userId: validUserId,
      clientEmail: normalizedEmail,
    });
    const ok = await insertOrderWithMargin(url, key, {
      id:             p.orderId,
      ...(validUserId ? { user_id: validUserId } : {}),
      type:           "achat",
      summary,
      total:          roundedTotal,
      payment_method: paymentMethodCode(p.collectionOperator || p.paymentMethod) || p.paymentMethod,
      proof_url:      p.paymentProofUrl || null,
      item_count:     p.items.length,
      client_name:    p.clientName,
      client_email:   normalizedEmail,
      client_phone:   p.clientPhone,
      client_city:    "Douala",
      status:         "pending",
      payment_status: "manual",
      payment_auto:   false,
      details: {
        ...detailsExtra,
        service,
        flow: p.flow ?? null,
        sourceUrl: p.sourceUrl ?? null,
        items: p.items,
        commission: p.commission ?? 0,
        commissionLabel: p.commissionLabel ?? null,
        serviceTotal: p.serviceTotal ?? roundedTotal,
        operatorFee: p.operatorFee ?? 0,
        operatorFeeLabel: p.operatorFeeLabel ?? null,
        depositAmount: p.depositAmount ?? roundedTotal,
        collectionOperator: p.collectionOperator ?? null,
        cryptoWallet: p.cryptoWallet ?? null,
        cryptoNetwork: p.cryptoNetwork ?? null,
        merchantPaypalEmail: CONTACT.paypalEmail,
        payoutTarget: p.payoutTarget ?? null,
        userId: validUserId ?? p.userId ?? null,
        payment_code: paymentMethodCode(p.collectionOperator || p.paymentMethod),
        payment_label: p.paymentMethod,
        payment_details: paymentDetails,
        payment_proof_url: p.paymentProofUrl || null,
      },
    }, service);
    if (!ok) {
      console.error("[notify-order] Échec sauvegarde commande Supabase:", {
        orderId: p.orderId,
        service,
        paymentMethod: p.paymentMethod,
        clientEmail: normalizedEmail,
      });
    }
    return ok;
  } catch (error) {
    console.error("[notify-order] Exception sauvegarde commande Supabase:", error);
    return false;
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(request: Request): Promise<Response> {
  const brevoKey = process.env.BREVO_API_KEY;
  if (!brevoKey) {
    return Response.json({ error: "Email non configuré" }, { status: 503 });
  }

  // Sécurité : secret interne optionnel (défini côté serveur) pour les endpoints de notification
  if (!isAuthorizedInternal(request)) return unauthorized();

  let p: NotifyPayload;
  try {
    p = await request.json() as NotifyPayload;
  } catch (e) {
    console.error("[notify-order] JSON invalide :", e);
    return Response.json({ error: "JSON invalide" }, { status: 400 });
  }

  if (!p.orderId || !p.clientEmail || !p.total || !Array.isArray(p.items)) {
    console.error("[notify-order] Champs requis manquants :", { orderId: p.orderId, clientEmail: p.clientEmail, total: p.total, items: Array.isArray(p.items) });
    return Response.json({ error: "Champs requis manquants" }, { status: 400 });
  }
  // Règle absolue : paymentMethod doit être fourni explicitement.
  // Pas de fallback silencieux — une commande sans paymentMethod est invalide.
  if (!p.paymentMethod || typeof p.paymentMethod !== "string" || !p.paymentMethod.trim()) {
    console.error("[notify-order] Mode de paiement manquant ou invalide :", p.paymentMethod);
    return Response.json({ error: "Mode de paiement manquant ou invalide" }, { status: 400 });
  }
  // Règle absolue : aucune donnée requise ne passe par un fallback.
  // Le téléphone client est obligatoire (Mobile Money / crypto / PayPal / etc.).
  const clientPhone = typeof p.clientPhone === "string" ? normalizeOrderPhone(p.clientPhone) : null;
  if (!clientPhone) {
    console.error("[notify-order] Numero de telephone invalide :", { raw: p.clientPhone, normalized: clientPhone });
    return Response.json({ error: "Numero invalide. +237 exige 9 chiffres ; les autres indicatifs, 7 à 12 chiffres." }, { status: 400 });
  }
  p = pricedTotal({
    ...p,
    clientEmail: p.clientEmail.toLowerCase().trim(),
    clientPhone,
    paymentMethod: p.paymentMethod.trim(),
    sourceUrl: publicSourceUrl(p.sourceUrl),
  });
  // Mode Crypto : l'adresse du wallet est obligatoire et propagée aux templates.
  if (p.paymentMethod.toLowerCase().includes("crypto") && (!p.cryptoWallet || typeof p.cryptoWallet !== "string" || !p.cryptoWallet.trim())) {
    console.error("[notify-order] Wallet crypto requis pour le mode Crypto :", { method: p.paymentMethod, wallet: p.cryptoWallet });
    return Response.json({ error: "Adresse wallet crypto requise pour le mode Crypto" }, { status: 400 });
  }

  // ── Anti-doublon : on ne bloque que si une commande pending identique
  //    (même email + même montant + même moyen de paiement) existe déjà.
  //    Une vente PayPal puis un achat PayPal avec le même email ne sont donc
  //    plus considérés comme des doublons.
  let duplicateOrder = false;
  const sbUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (sbUrl && sbKey) {
    try {
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const dupRes = await fetch(
        `${sbUrl}/rest/v1/orders` +
        `?select=id,total,payment_method,created_at` +
        `&client_email=eq.${encodeURIComponent(p.clientEmail)}` +
        `&status=eq.pending` +
        `&created_at=gte.${encodeURIComponent(since)}` +
        `&order=created_at.desc` +
        `&limit=5`,
        { headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` } },
      );
      if (dupRes.ok) {
        const rows = await dupRes.json().catch(() => []);
        duplicateOrder = Array.isArray(rows) && rows.some((r: { total?: number; payment_method?: string }) =>
          Number(r.total) === Number(p.total) &&
          String(r.payment_method ?? "") === String(p.paymentMethod ?? ""),
        );
      }
    } catch { /* ignore */ }
  }

  const senderIdRaw = process.env.BREVO_SENDER_ID;
  const sender = senderIdRaw
    ? { id: parseInt(senderIdRaw, 10) }
    : { name: "Chreol Empire", email: process.env.BREVO_SENDER_EMAIL ?? "contact@chreolempire.com" };
  const adminMail = process.env.ADMIN_EMAIL ?? "contact@chreolempire.com";
  const ref       = p.orderId.slice(-8).toUpperCase();

  if (duplicateOrder) {
    // Commande déjà notifiée / enregistrée → on évite un double email + double insert
    return Response.json({ ok: true, duplicate: true, ref, admin: 0, client: 0, telegram: 0 });
  }

  const [markDoneUrl, markCancelUrl] = await Promise.all([
    buildMarkDoneUrl(p, "done"),
    buildMarkDoneUrl(p, "cancel"),
  ]);

  // Save to Supabase avant notifications (try/catch strict : n'empêche jamais l'envoi des notifications)
  const saved = await saveOrderToSupabase(p);

  const [adminStatus, clientStatus, telegramStatus] = await Promise.all([
    (async (): Promise<number> => {
      try {
        console.log("[notify-order] Tentative d'envoi email admin...", { ref, to: adminMail });
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": brevoKey },
          body: JSON.stringify({
            sender,
            to: [{ email: adminMail, name: "Chreol Empire Admin" }],
            subject: p.flow === "sell"
              ? `💸 Vente PayPal #${ref} — ${(p.eurAmount ?? 0).toFixed(2)}€ → ${p.total.toLocaleString("fr-FR")} FCFA`
              : `🛍️ Commande #${ref} — ${p.total.toLocaleString("fr-FR")} FCFA via ${p.paymentMethod}`,
            htmlContent: buildAdminEmail(p, markDoneUrl, markCancelUrl),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error(`[notify-order] Tentative d'envoi email admin échouée (${res.status}):`, errText.slice(0, 500));
        }
        return res.status;
      } catch (error) {
        console.error("[notify-order] Tentative d'envoi email admin erreur:", error);
        return 500;
      }
    })(),
    (async (): Promise<number> => {
      try {
        console.log("[notify-order] Tentative d'envoi email client...", { ref, to: p.clientEmail });
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": brevoKey },
          body: JSON.stringify({
            sender,
            to: [{ email: p.clientEmail, name: p.clientName }],
            subject: p.flow === "sell"
              ? `💸 Vente PayPal #${ref} — envoyez ${(p.eurAmount ?? 0).toFixed(2)}€`
              : `✅ Commande confirmée #${ref} — Chreol Empire`,
            htmlContent: buildClientEmail(p),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error(`[notify-order] Tentative d'envoi email client échouée (${res.status}):`, errText.slice(0, 500));
        }
        return res.status;
      } catch (error) {
        console.error("[notify-order] Tentative d'envoi email client erreur:", error);
        return 500;
      }
    })(),
    sendTelegram(p, markDoneUrl, markCancelUrl),
  ]);

  console.log(`[notify-order] ref=${ref} saved=${saved} flow=${p.flow ?? "n/a"} total=${p.total} admin=${adminStatus} client=${clientStatus} telegram=${telegramStatus}`);

  return Response.json({ ok: true, saved, ref, admin: adminStatus, client: clientStatus, telegram: telegramStatus });
}
