import { NextRequest } from "next/server";
import { chreolApiBase, type CatalogItem } from "@/lib/catalog";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ service: string }> },
): Promise<Response> {
  const { service } = await context.params;
  const slug = String(service ?? "").trim().toLowerCase();
  if (!slug) {
    return Response.json({ items: [] as CatalogItem[] }, { status: 400 });
  }

  try {
    const res = await fetch(`${chreolApiBase()}/api/catalog/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      return Response.json({ items: [] as CatalogItem[] }, { headers: { "Cache-Control": "no-store" } });
    }
    const data = await res.json().catch(() => ({}));
    const items: CatalogItem[] = Array.isArray(data?.items) ? data.items : [];
    return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ items: [] as CatalogItem[] }, { headers: { "Cache-Control": "no-store" } });
  }
}
