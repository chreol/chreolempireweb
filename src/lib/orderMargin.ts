export function marginForService(service: string, total: number): { cost: number; profit: number } {
  const amount = Math.max(0, Math.round(Number(total) || 0));
  const key = service.toLowerCase();
  let profit = 0;
  if (key.includes("crypto")) profit = Math.round(amount * 0.05);
  else if (key.includes("uba")) profit = Math.min(500, amount);
  else if (key.includes("coupon")) profit = Math.round(amount * 0.10);
  return { cost: amount - profit, profit };
}

export function readAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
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
  return /cost|profit|PGRST204|schema cache/i.test(body);
}

export async function insertOrderWithMargin(url: string, key: string, row: Row, service: string): Promise<boolean> {
  const total = Number(row.total) || 0;
  const margin = marginForService(service, total);
  const previous = row.details && typeof row.details === "object" ? row.details as Row : {};
  const details = { ...previous, cost: margin.cost, profit: margin.profit };
  const payload = { ...row, details, cost: margin.cost, profit: margin.profit };
  const endpoint = `${url}/rest/v1/orders`;

  let response = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(payload) });
  if (response.status === 409 && row.id) {
    response = await fetch(`${endpoint}?id=eq.${encodeURIComponent(String(row.id))}`, {
      method: "PATCH",
      headers: headers(key),
      body: JSON.stringify({ cost: margin.cost, profit: margin.profit, details }),
    });
  }
  if (response.ok) return true;

  const body = await response.text();
  if (!missingColumn(body)) {
    console.error("[orders] enregistrement marge", response.status);
    return false;
  }

  const slim = { ...row, details };
  const retry = await fetch(endpoint, { method: "POST", headers: headers(key), body: JSON.stringify(slim) });
  if (retry.status === 409 && row.id) {
    const patched = await fetch(`${endpoint}?id=eq.${encodeURIComponent(String(row.id))}`, {
      method: "PATCH",
      headers: headers(key),
      body: JSON.stringify({ details }),
    });
    return patched.ok;
  }
  if (!retry.ok) console.error("[orders] enregistrement marge", retry.status);
  return retry.ok;
}
