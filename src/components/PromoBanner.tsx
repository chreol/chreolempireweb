"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { PROMOS, type Promo } from "@/lib/promos";
import { PROMO_END_DATE, isPromoActive } from "@/config/promoConfig";

const DISMISS_KEY = "promo_banner_dismissed";

export default function PromoBanner() {
  const [visible, setVisible] = useState(false);
  const [countdown, setCountdown] = useState("");
  const [published, setPublished] = useState<Promo | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        const offer = Array.isArray(data?.offers) ? data.offers[0] : null;
        if (!cancelled && offer?.title) setPublished(offer as Promo);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const fallback = PROMOS.find(p => {
    const expired = p.expiresAt ? new Date(p.expiresAt).getTime() < Date.now() : false;
    const soldOut = p.remaining !== null && p.remaining === 0;
    return !expired && !soldOut;
  }) ?? PROMOS[0] ?? null;
  const promo = published ?? fallback;

  const live = Boolean(published);
  const dismissId = published ? `offer:${published.id}` : "campaign";
  const countdownTarget = published?.expiresAt
    ? new Date(published.expiresAt).getTime()
    : live
      ? 0
      : PROMO_END_DATE.getTime();

  const formatCountdown = useCallback((target: number) => {
    const diff = target - Date.now();
    if (diff <= 0) return "";
    const d = Math.floor(diff / 86_400_000);
    const h = Math.floor((diff % 86_400_000) / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    const s = Math.floor((diff % 60_000) / 1_000);
    const clock = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return d > 0 ? `${d}j ${clock}` : clock;
  }, []);

  useEffect(() => {
    if (!live && !isPromoActive()) return;
    if (sessionStorage.getItem(DISMISS_KEY) === dismissId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- affichage différé après lecture de sessionStorage
    setVisible(true);
  }, [live, dismissId]);

  useEffect(() => {
    if (!countdownTarget) {
      setCountdown("");
      return;
    }
    const tick = () => {
      const next = formatCountdown(countdownTarget);
      setCountdown(next);
      if (!next && !live) setVisible(false);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [countdownTarget, formatCountdown, live]);

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, dismissId);
    setVisible(false);
  }

  if (!visible || !promo || (!live && !isPromoActive())) return null;

  return (
    <div
      role="banner"
      className="flex items-center justify-between gap-2 px-4 py-2 text-xs font-bold select-none"
      style={{ background: promo.badgeColor, color: "#000" }}
    >
      <div className="flex items-center gap-2 flex-1 min-w-0 justify-center flex-wrap">
        <span>{promo.badge}</span>
        <span className="truncate">{promo.title} — {promo.promoPrice.toLocaleString("fr-FR")} {promo.currency}</span>
        {countdown && (
          <span className="font-black tabular-nums px-2 py-0.5 rounded-full text-[10px]"
            style={{ background: "rgba(0,0,0,0.18)" }}>
            ⏱ {countdown}
          </span>
        )}
        <Link href="/promo"
          className="shrink-0 rounded-full px-3 py-1 text-[11px] font-black whitespace-nowrap transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
          style={{ background: "#0A0A0A", color: "#FFFFFF" }}>
          Voir la promo
        </Link>
      </div>
      <button
        onClick={dismiss}
        aria-label="Fermer la bannière"
        className="shrink-0 w-5 h-5 flex items-center justify-center rounded-full transition-opacity hover:opacity-60"
        style={{ background: "rgba(0,0,0,0.15)" }}>
        ×
      </button>
    </div>
  );
}
