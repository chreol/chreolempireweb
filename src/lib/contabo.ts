import mysql from "mysql2/promise";

let pool: mysql.Pool | null = null;

function mysqlUrl(): string {
  const direct = process.env.CONTABO_DATABASE_URL?.trim();
  if (direct) return direct;
  const database = process.env.MYSQL_DATABASE?.trim() ?? "";
  if (database.startsWith("mysql://")) return database;
  const host = process.env.MYSQL_HOST?.trim();
  const user = process.env.MYSQL_USERNAME?.trim();
  if (!host || !user || !database) return "";
  const password = encodeURIComponent(process.env.MYSQL_PASSWORD ?? "");
  const port = process.env.MYSQL_PORT?.trim() || "3306";
  return `mysql://${encodeURIComponent(user)}:${password}@${host}:${port}/${encodeURIComponent(database)}`;
}

function stockApiBase(): string {
  const raw = process.env.CHREOL_API_URL?.trim() || "";
  if (raw.startsWith("http") && !raw.includes(":3850")) return raw.replace(/\/$/, "");
  return "https://api.chreolempire.com";
}

function mysqlIsLocal(): boolean {
  const url = (process.env.CONTABO_DATABASE_URL || "").trim();
  let host = (process.env.MYSQL_HOST || "").trim().toLowerCase();
  if (url.toLowerCase().startsWith("mysql://")) {
    try { host = new URL(url).hostname.toLowerCase(); } catch { /* garde MYSQL_HOST */ }
  }
  return host === "" || host === "127.0.0.1" || host === "localhost" || host === "::1";
}

export function contaboConfigured(): boolean {
  return mysqlIsLocal() || Boolean(mysqlUrl());
}

async function stockApi(path: string, init?: RequestInit): Promise<{ codes?: Array<Record<string, unknown>>; inserted?: number; removed?: boolean; error?: string }> {
  const response = await fetch(`${stockApiBase()}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Connexion Contabo impossible");
  return data;
}

function toRow(row: Record<string, unknown>, source: "gift" | "catalog"): GiftCodeRow {
  const sku = String(row.sku || row.table || row.product || "");
  const name = String(row.name || row.label || "");
  return {
    id: Number(row.id) || 0,
    product: stockCategory(source === "catalog" ? String(row.table || sku) : `${sku} ${name}`),
    label: name || sku,
    code: String(row.code || ""),
    created_at: String(row.createdAt || row.created_at || ""),
    source,
    table: String(row.table || ""),
  };
}

function database() {
  const url = mysqlUrl();
  if (!url) throw new Error("CONTABO_DATABASE_URL manquant");
  if (!pool) pool = mysql.createPool(url);
  return pool;
}

async function ready() {
  const db = database();
  await db.execute(`
    CREATE TABLE IF NOT EXISTS gift_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      product VARCHAR(120) NOT NULL,
      label VARCHAR(120) NOT NULL,
      code VARCHAR(500) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  return db;
}

export interface GiftCodeRow {
  id: number;
  product: string;
  label: string;
  code: string;
  created_at: string;
  source: "gift" | "catalog";
  table: string;
}

export function stockCategory(value: string): string {
  const raw = value.toLowerCase();
  if (raw.includes("psn") || raw.includes("playstation")) return "PlayStation";
  if (raw.includes("robux") || raw.includes("roblox")) return "Roblox";
  if (raw.includes("itune")) return "iTunes";
  if (raw.includes("xbox")) return "Xbox";
  if (raw.includes("steam")) return "Steam";
  if (raw.includes("google")) return "Google Play";
  if (raw.includes("netflix")) return "Netflix";
  if (raw.includes("spotify")) return "Spotify";
  if (raw.includes("amazon")) return "Amazon";
  if (raw.includes("nitendo") || raw.includes("nintendo")) return "Nintendo";
  return value.trim() || "Autre";
}

export async function listGiftCodes(search = ""): Promise<GiftCodeRow[]> {
  if (mysqlIsLocal()) {
    const [gift, catalog] = await Promise.all([
      stockApi("/codes"),
      stockApi("/stock/items").catch(() => ({ codes: [] as Array<Record<string, unknown>> })),
    ]);
    const needle = search.trim().toLowerCase();
    return [...(gift.codes ?? []).map((row) => toRow(row, "gift")), ...(catalog.codes ?? []).map((row) => toRow(row, "catalog"))]
      .filter((row) => row.code && (!needle || `${row.product} ${row.label} ${row.code}`.toLowerCase().includes(needle)))
      .slice(0, 500);
  }
  const db = await ready();
  const q = `%${search.trim()}%`;
  const [rows] = await db.execute(
    `SELECT id, product, label, code, created_at
     FROM gift_codes
     WHERE product LIKE ? OR label LIKE ? OR code LIKE ?
     ORDER BY id DESC
     LIMIT 500`,
    [q, q, q],
  );
  return rows as GiftCodeRow[];
}

export async function insertGiftCodes(product: string, label: string, codes: string[]): Promise<number> {
  const clean = codes.map((code) => code.trim()).filter(Boolean).slice(0, 100);
  if (!product.trim() || !label.trim() || clean.length === 0) return 0;
  if (mysqlIsLocal()) {
    const data = await stockApi("/codes/add", {
      method: "POST",
      body: JSON.stringify({ sku: product.trim().slice(0, 120), name: label.trim().slice(0, 120), priceXaf: 0, codes: clean }),
    });
    return Number(data.inserted) || 0;
  }
  const db = await ready();
  for (const code of clean) {
    await db.execute(
      "INSERT INTO gift_codes (product, label, code) VALUES (?, ?, ?)",
      [product.trim().slice(0, 120), label.trim().slice(0, 120), code.slice(0, 500)],
    );
  }
  return clean.length;
}

export async function deleteGiftCode(id: number, source = "gift", table = ""): Promise<boolean> {
  if (mysqlIsLocal()) {
    const data = source === "catalog"
      ? await stockApi("/stock/remove", { method: "POST", body: JSON.stringify({ id, table }) })
      : await stockApi("/codes/remove", { method: "POST", body: JSON.stringify({ id }) });
    return Boolean(data.removed);
  }
  const db = await ready();
  const [result] = await db.execute("DELETE FROM gift_codes WHERE id = ?", [id]);
  return Number((result as mysql.ResultSetHeader).affectedRows) > 0;
}
