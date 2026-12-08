export interface CatalogItem {
  id: number;
  service_slug: string;
  label: string;
  price: number;
  is_active: boolean;
  created_at?: string;
}

export const CATALOG_SERVICES = [
  { id: "pubg", name: "PUBG Mobile (UC)" },
  { id: "psn", name: "PSN PlayStation" },
  { id: "robux", name: "Robux" },
  { id: "roblox-eur", name: "Roblox — Carte cadeau" },
  { id: "steam", name: "Steam" },
  { id: "razer", name: "Razer Gold" },
  { id: "nintendo", name: "Nintendo eShop" },
  { id: "itunes", name: "iTunes / App Store" },
  { id: "googleplay", name: "Google Play" },
] as const;

export function catalogServiceLabel(serviceSlug: string): string {
  return CATALOG_SERVICES.find((s) => s.id === serviceSlug)?.name ?? serviceSlug;
}

export function chreolApiBase(): string {
  const raw = process.env.CHREOL_API_URL?.trim()
    || process.env.NEXT_PUBLIC_CHREOL_API_URL?.trim()
    || "https://api.chreolempire.com";
  return raw.replace(/\/+$/, "");
}
