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

function missingColumn(body: string): boolean {
  return /cost|profit|payout|proof_url|PGRST204|schema cache/i.test(body);
}

function stripOptionalColumns(row: Row): Row {
  const { proof_url: _proofUrl, cost: _cost, profit: _profit, payout: _payout, ...rest } = row;
  return rest;
}

export async function insertOrderWithMargin(url: string, key: string, row: Row, service: string): Promise<boolean> {
  const total = Number(row.total) || 0;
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
  const payload = { ...row, details, cost: margin.cost, profit: margin.profit, payout: margin.payout };
  const endpoint = `${url}/rest/v1/orders`;

  let response = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(payload) });
  if (response.status === 409 && row.id) {
    response = await fetch(`${endpoint}?id=eq.${encodeURIComponent(String(row.id))}`, {
      method: "PATCH",
      headers: headers(key),
      body: JSON.stringify({
        total: row.total,
        payment_method: row.payment_method,
        proof_url: row.proof_url,
        cost: margin.cost,
        profit: margin.profit,
        payout: margin.payout,
        details,
      }),
    });
  }
  if (response.ok) return true;

  const body = await response.text();
  if (!missingColumn(body)) {
    console.error("[orders] enregistrement marge", response.status, body);
    return false;
  }

  const slim = { ...stripOptionalColumns(row), details };
  const retry = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(slim) });
  if (retry.status === 409 && row.id) {
    const patched = await fetch(`${endpoint}?id=eq.${encodeURIComponent(String(row.id))}`, {
      method: "PATCH",
      headers: headers(key),
      body: JSON.stringify({
        total: row.total,
        payment_method: row.payment_method,
        details,
      }),
    });
    if (!patched.ok) {
      console.error("[orders] patch fallback", patched.status, await patched.text().catch(() => ""));
    }
    return patched.ok;
  }
  if (!retry.ok) {
    console.error("[orders] enregistrement marge fallback", retry.status, await retry.text().catch(() => ""));
  }
  return retry.ok;
}
