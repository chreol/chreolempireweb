export const SERVICES = [
  "cartes-cadeaux", "crypto", "paypal", "coupons", "uba", "factures", "transfert", "autre",
] as const;

export const SERVICE_LABEL: Record<string, string> = {
  "cartes-cadeaux": "Cartes cadeaux",
  crypto: "Crypto",
  paypal: "PayPal",
  coupons: "Coupons",
  uba: "UBA",
  factures: "Factures",
  transfert: "Transfert",
  autre: "Autre",
};

type ServiceOrder = {
  summary?: string;
  details?: { service?: string; sourceUrl?: string; flow?: string | null; is_payout_service?: boolean } | null;
};

export function isPayoutService(order: ServiceOrder): boolean {
  const flag = order.details?.is_payout_service;
  if (flag === true || flag === false) return flag;
  const key = orderServiceKey(order);
  const flow = String(order.details?.flow ?? "").toLowerCase();
  const summary = (order.summary ?? "").toLowerCase();
  if (key === "coupons") return true;
  if (key === "paypal") return flow !== "buy" && !summary.includes("achat");
  if (key === "crypto") return flow === "sell" || summary.includes("vente");
  return false;
}

export function orderServiceKey(order: { summary?: string; details?: { service?: string; sourceUrl?: string } | null }): string {
  const explicit = String(order.details?.service ?? "").toLowerCase();
  const url = String(order.details?.sourceUrl ?? "").toLowerCase();
  const slug = url.split("?")[0].split("/").filter(Boolean).pop() ?? "";
  const blob = `${explicit} ${slug} ${order.summary ?? ""}`.toLowerCase();
  const keys = ["cartes-cadeaux", "crypto", "paypal", "coupons", "uba", "factures", "transfert"];
  for (const key of keys) {
    if (explicit === key || explicit.startsWith(`${key} `) || explicit.startsWith(`${key}-`) || slug === key) return key;
  }
  if (blob.includes("paypal")) return "paypal";
  if (blob.includes("crypto") || blob.includes("usdt") || blob.includes("btc")) return "crypto";
  if (blob.includes("coupon") || blob.includes("transcash") || /\bpcs\b/.test(blob)) return "coupons";
  if (blob.includes("uba")) return "uba";
  if (blob.includes("facture") || blob.includes("eneo") || blob.includes("canal") || blob.includes("camwater")) return "factures";
  if (blob.includes("transfert")) return "transfert";
  if (blob.includes("psn") || blob.includes("itunes") || blob.includes("roblox") || blob.includes("steam") || blob.includes("pubg") || blob.includes("carte cadeau")) return "cartes-cadeaux";
  return "autre";
}
