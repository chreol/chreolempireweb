import { isPayoutService } from "@/lib/orderService";

const PAYPAL_BUY = 520;
const PAYPAL_SELL = 700;

export type ServiceEconomics = { cost: number; profit: number; payout: number; isPayout: boolean };

export function economicsForService(
  service: string,
  total: number,
  hint?: { flow?: string; summary?: string },
): ServiceEconomics {
  const amount = Math.max(0, Math.round(Number(total) || 0));
  const key = service.toLowerCase();
  const text = `${hint?.flow ?? ""} ${hint?.summary ?? ""}`.toLowerCase();
  const paypalBuy = key.includes("paypal") && (hint?.flow === "buy" || text.includes("achat"));
  const paypalSell = key.includes("paypal") && !paypalBuy;
  const cryptoSell = key.includes("crypto") && (hint?.flow === "sell" || text.includes("vente"));

  if (key.includes("coupon")) {
    const profit = Math.round(amount * 0.10);
    return { payout: amount, cost: amount, profit, isPayout: true };
  }
  if (paypalSell) {
    const profit = Math.round(amount * (PAYPAL_SELL - PAYPAL_BUY) / PAYPAL_BUY);
    return { payout: amount, cost: amount, profit, isPayout: true };
  }
  if (paypalBuy) {
    const cost = Math.round(amount * PAYPAL_BUY / PAYPAL_SELL);
    return { payout: 0, cost, profit: amount - cost, isPayout: false };
  }
  if (cryptoSell) {
    const profit = Math.round(amount * 0.05);
    return { payout: amount, cost: amount, profit, isPayout: true };
  }
  if (key.includes("crypto")) {
    const profit = Math.round(amount * 0.05);
    return { payout: 0, cost: amount - profit, profit, isPayout: false };
  }
  if (key.includes("uba")) {
    const profit = Math.min(500, amount);
    return { payout: 0, cost: amount - profit, profit, isPayout: false };
  }
  return { payout: 0, cost: amount, profit: 0, isPayout: false };
}

export function marginForService(service: string, total: number): { cost: number; profit: number } {
  const { cost, profit } = economicsForService(service, total);
  return { cost, profit };
}

export function readAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function cashMovement(order: {
  summary?: string;
  total: number;
  cost?: number | null;
  profit?: number | null;
  payout?: number | null;
  details?: { service?: string; sourceUrl?: string; flow?: string | null; is_payout_service?: boolean; cost?: unknown; profit?: unknown; payout?: unknown } | null;
}): { isPayout: boolean; cashIn: number; payout: number; profit: number } {
  const total = Math.max(0, Number(order.total) || 0);
  const isPayout = isPayoutService(order);
  const storedPayout = readAmount(order.payout) ?? readAmount(order.details?.payout);
  const storedProfit = readAmount(order.profit) ?? readAmount(order.details?.profit);
  const cost = readAmount(order.cost) ?? readAmount(order.details?.cost);
  if (isPayout) {
    return { isPayout: true, cashIn: 0, payout: storedPayout ?? total, profit: storedProfit ?? 0 };
  }
  return {
    isPayout: false,
    cashIn: total,
    payout: 0,
    profit: storedProfit ?? (cost === null ? 0 : total - cost),
  };
}

type Row = Record<string, unknown>;

function headers(key: string) {
  return {
    "Content-Type": "application/json",
    apikey: key,
    Authorization: `Bearer ${key}`,
    Prefer: "return=minimal",
  };
}

export async function insertOrderWithMargin(url: string, key: string, row: Row, service: string): Promise<boolean> {
  const total = Math.round(Number(row.total) || 0);
  const previous = row.details && typeof row.details === "object" ? row.details as Row : {};
  const margin = economicsForService(service, total, {
    flow: typeof previous.flow === "string" ? previous.flow : undefined,
    summary: typeof row.summary === "string" ? row.summary : undefined,
  });
  const details = {
    ...previous,
    cost: margin.cost,
    profit: margin.profit,
    payout: margin.payout,
    is_payout_service: margin.isPayout,
  };
  const payload: Row = {
    ...row,
    total,
    details,
    cost: margin.cost,
    profit: margin.profit,
    payout: margin.payout,
  };
  const endpoint = `${url}/rest/v1/orders`;

  let response = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(payload) });
  if (response.status === 400) {
    const errText = await response.clone().text().catch(() => "");
    console.error("[orders] insert 400 initial :", { id: row.id, service, errText });
    if (errText.includes("user_id") && "user_id" in payload) {
      const rest = { ...payload };
      delete rest.user_id;
      response = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(rest) });
    }
    if (response.status === 400) {
      const retryCore: Row = {
        id: row.id,
        summary: row.summary,
        total,
        payment_method: row.payment_method,
        client_name: row.client_name,
        client_email: row.client_email,
        client_phone: row.client_phone,
        status: row.status ?? "pending",
        payment_status: row.payment_status ?? "manual",
        details,
      };
      if (row.user_id && !errText.includes("user_id")) retryCore.user_id = row.user_id;
      console.warn("[orders] fallback insert colonnes essentielles :", { id: row.id, service });
      response = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(retryCore) });
    }
  }
  if (response.status === 409 && row.id) {
    response = await fetch(`${endpoint}?id=eq.${encodeURIComponent(String(row.id))}`, {
      method: "PATCH",
      headers: headers(key),
      body: JSON.stringify({
        total,
        payment_method: row.payment_method,
        proof_url: row.proof_url ?? null,
        ...(row.user_id ? { user_id: row.user_id } : {}),
        ...(row.client_email ? { client_email: row.client_email } : {}),
        cost: margin.cost,
        profit: margin.profit,
        payout: margin.payout,
        details,
      }),
    });
  }
  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    console.error("[orders] échec enregistrement commande Supabase :", {
      status: response.status,
      id: row.id,
      service,
      payment_method: row.payment_method,
      client_email: row.client_email,
      errBody,
    });
    return false;
  }
  return true;
}
