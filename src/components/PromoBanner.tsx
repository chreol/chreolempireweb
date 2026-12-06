"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PROMOS, promoStillLive, type Promo } from "@/lib/promos";
import type { PublishedCode } from "@/lib/publishedCatalog";

const DISMISS_KEY = "promo_banner_dismissed";

type Slide = { id: string; label: string; endsAt: number | null };

function slidesFrom(offers: Promo[], codes: PublishedCode[], now: number): Slide[] {
  const offerSlides = offers.filter((promo) => promoStillLive(promo, now)).map((promo) => ({
    id: promo.id,
    label: `${promo.badge} ${promo.title} — ${promo.promoPrice.toLocaleString("fr-FR")} ${promo.currency}`,
    endsAt: promo.expiresAt ? new Date(promo.expiresAt).getTime() : null,
  }));
  const codeSlides = codes.filter((code) => !code.expiresAt || new Date(code.expiresAt).getTime() > now).map((code) => ({
    id: code.code,
    label: code.type === "percent"
      ? `Code ${code.code} — -${code.value}%`
      : `Code ${code.code} — -${code.value.toLocaleString("fr-FR")} FCFA`,
    endsAt: code.expiresAt ? new Date(code.expiresAt).getTime() : null,
  }));
  const catalog = PROMOS.filter((promo) => promoStillLive(promo, now)).map((promo) => ({
    id: promo.id,
    label: `${promo.badge} ${promo.title} — ${promo.promoPrice.toLocaleString("fr-FR")} ${promo.currency}`,
    endsAt: promo.expiresAt ? new Date(promo.expiresAt).getTime() : null,
  }));
  const seen = new Set<string>();
  return [...offerSlides, ...codeSlides, ...catalog].filter((slide) => {
    if (seen.has(slide.id)) return false;
    seen.add(slide.id);
    return true;
  });
}

export default function PromoBanner() {
  const [visible, setVisible] = useState(false);
  const [offers, setOffers] = useState<Promo[]>([]);
  const [codes, setCodes] = useState<PublishedCode[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch("/api/catalog", { cache: "no-store" })
        .then((res) => res.json())
        .then((data) => {
          if (cancelled) return;
          setOffers(Array.isArray(data?.offers) ? data.offers : []);
          setCodes(Array.isArray(data?.codes) ? data.codes : []);
        })
        .catch(() => {});
    };
    load();
    const refresh = window.setInterval(load, 15000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(refresh);
      window.clearInterval(clock);
    };
  }, []);

  const slides = slidesFrom(offers, codes, now);

  useEffect(() => {
    if (slides.length === 0) return;
    if (sessionStorage.getItem(DISMISS_KEY) === "strip") return;
    setVisible(true);
  }, [slides.length]);

  if (!visible || slides.length === 0) return null;
  const loop = [...slides, ...slides];

  return (
    <div role="banner" className="flex items-center gap-2 px-3 py-2 text-xs font-bold" style={{ background: "#C9A84C", color: "#0A0A0A" }}>
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="promo-ltr flex w-max items-center gap-8">
          {loop.map((slide, index) => {
            const left = slide.endsAt ? Math.max(0, slide.endsAt - now) : 0;
            const clock = slide.endsAt
              ? `${Math.floor(left / 86_400_000)}j ${String(Math.floor((left % 86_400_000) / 3_600_000)).padStart(2, "0")}:${String(Math.floor((left % 3_600_000) / 60_000)).padStart(2, "0")}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`
              : "";
            return (
              <span key={`${slide.id}-${index}`} className="inline-flex items-center gap-2 whitespace-nowrap">
                <span>{slide.label}</span>
                {clock && <span className="tabular-nums">{clock}</span>}
              </span>
            );
          })}
        </div>
      </div>
      <Link href="/promo" className="inline-flex min-h-10 shrink-0 items-center rounded-full px-3 text-[11px] font-black text-white transition-transform duration-150 ease-out active:scale-[0.96]" style={{ background: "#0A0A0A" }}>
        Voir
      </Link>
      <button
        type="button"
        onClick={() => { sessionStorage.setItem(DISMISS_KEY, "strip"); setVisible(false); }}
        aria-label="Fermer les promotions"
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform duration-150 ease-out active:scale-[0.96]"
        style={{ background: "rgba(0,0,0,0.12)" }}
      >
        ×
      </button>
      <style>{`
        @keyframes promo-ltr { from { transform: translateX(-50%); } to { transform: translateX(0); } }
        .promo-ltr { animation: promo-ltr 32s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .promo-ltr { animation: none; } }
      `}</style>
    </div>
  );
}
