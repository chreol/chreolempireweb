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

export function contaboConfigured(): boolean {
  return Boolean(mysqlUrl());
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
}

export async function listGiftCodes(search = ""): Promise<GiftCodeRow[]> {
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
  const db = await ready();
  const clean = codes.map((code) => code.trim()).filter(Boolean).slice(0, 200);
  if (!product.trim() || !label.trim() || clean.length === 0) return 0;
  for (const code of clean) {
    await db.execute(
      "INSERT INTO gift_codes (product, label, code) VALUES (?, ?, ?)",
      [product.trim().slice(0, 120), label.trim().slice(0, 120), code.slice(0, 500)],
    );
  }
  return clean.length;
}

export async function deleteGiftCode(id: number): Promise<boolean> {
  const db = await ready();
  const [result] = await db.execute("DELETE FROM gift_codes WHERE id = ?", [id]);
  return Number((result as mysql.ResultSetHeader).affectedRows) > 0;
}
