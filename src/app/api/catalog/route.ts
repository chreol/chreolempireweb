import { codeRowToPublished, offerRowToPromo } from "@/lib/publishedCatalog";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function sbKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY
    ?? process.env.SUPABASE_SERVICE_KEY
    ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ?? "";
}

async function readTable(url: string, key: string, table: string): Promise<Record<string, unknown>[]> {
  try {
    const res = await fetch(`${url}/rest/v1/${table}?select=*&order=created_at.desc`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function GET(): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = sbKey();
  const empty = { offers: [], codes: [] };
  if (!url || !key) {
    return Response.json(empty, { headers: { "Cache-Control": "no-store" } });
  }

  const now = Date.now();
  const [offerRows, codeRows] = await Promise.all([
    readTable(url, key, "offers"),
    readTable(url, key, "promo_codes"),
  ]);

  return Response.json({
    offers: offerRows.map((row) => offerRowToPromo(row, now)).filter((row) => row !== null),
    codes: codeRows.map((row) => codeRowToPublished(row, now)).filter((row) => row !== null),
  }, { headers: { "Cache-Control": "no-store" } });
}
