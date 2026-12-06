import type { Promo } from "@/lib/promos";

export interface PublishedCode {
  code: string;
  type: "percent" | "fixed";
  value: number;
  minOrder: number;
  expiresAt: string | null;
  description: string;
}

const SERVICE_EMOJI: Record<string, string> = {
  "cartes-cadeaux": "🎮",
  crypto: "₿",
  paypal: "💸",
  coupons: "🎟️",
  uba: "🏦",
  factures: "📄",
};

function expired(value: string | null | undefined, now: number): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time < now;
}

export function offerRowToPromo(row: Record<string, unknown>, now = Date.now()): Promo | null {
  if (row.active === false) return null;
  const expiresAt = typeof row.expires_at === "string" && row.expires_at ? row.expires_at : null;
  if (expired(expiresAt, now)) return null;

  const title = String(row.title ?? "").trim();
  if (!title) return null;

  const price = Number(row.price) || 0;
  const promoPrice = Number(row.promo_price) > 0 ? Number(row.promo_price) : price;
  const currency = String(row.currency ?? "FCFA").includes("€") || String(row.currency ?? "").toUpperCase() === "EUR" ? "€" : "FCFA";
  const service = String(row.service ?? "cartes-cadeaux");
  const discountPct = price > promoPrice ? Math.round((1 - promoPrice / price) * 100) : 0;
  const badge = String(row.badge ?? "").trim() || "Offre";
  const description = String(row.description ?? "").trim() || "Offre publiée depuis l'administration.";
  const whatsappPrefill = String(row.wa_prefill ?? "").trim()
    || `Bonjour, je souhaite profiter de l'offre « ${title} » à ${promoPrice.toLocaleString("fr-FR")} ${currency}.`;

  return {
    id: String(row.id ?? title),
    emoji: SERVICE_EMOJI[service] ?? "🔥",
    badge,
    badgeColor: "#F59E0B",
    title,
    description,
    originalPrice: price,
    promoPrice,
    currency,
    discountPct,
    service,
    product: "",
    expiresAt,
    maxQty: null,
    remaining: null,
    whatsappPrefill,
  };
}

export function codeRowToPublished(row: Record<string, unknown>, now = Date.now()): PublishedCode | null {
  if (row.active === false) return null;
  const code = String(row.code ?? "").trim().toUpperCase();
  if (!code) return null;
  const expiresAt = typeof row.expires_at === "string" && row.expires_at ? row.expires_at : null;
  if (expired(expiresAt, now)) return null;
  const maxUses = Number(row.max_uses) || 0;
  const uses = Number(row.uses) || 0;
  if (maxUses > 0 && uses >= maxUses) return null;
  const type = row.type === "fixed" ? "fixed" : "percent";
  return {
    code,
    type,
    value: Number(row.value) || 0,
    minOrder: Number(row.min_order) || 0,
    expiresAt,
    description: String(row.description ?? "").trim(),
  };
}
