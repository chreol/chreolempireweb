"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, EyeOff, Timer } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MobileAutoHidePreviewProps {
  label: string;
  durationMs?: number;
  children: ReactNode;
}

export default function MobileAutoHidePreview({
  label,
  durationMs = 60_000,
  children,
}: MobileAutoHidePreviewProps) {
  const { lang } = useLanguage();
  const isEn = lang === "en";
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const [isMobile, setIsMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isMobile || !mobileOpen) return;
    const hideTimer = window.setTimeout(() => {
      setMobileOpen(false);
    }, durationMs);
    const tickInterval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => {
      window.clearTimeout(hideTimer);
      window.clearInterval(tickInterval);
    };
  }, [isMobile, mobileOpen, durationMs]);

  function openPreview() {
    setSecondsLeft(totalSeconds);
    setMobileOpen(true);
  }

  function closePreview() {
    setMobileOpen(false);
  }

  if (!isMobile) {
    return <>{children}</>;
  }

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / totalSeconds) * 100));

  return (
    <div>
      <AnimatePresence mode="wait" initial={false}>
        {mobileOpen ? (
          <motion.div
            key="preview-open"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {/* Live countdown bar */}
            <div
              className="mb-2.5 rounded-2xl px-3.5 py-2 overflow-hidden"
              style={{
                background: "var(--bg-card)",
                boxShadow: "0 0 0 1px rgba(245,158,11,0.28)",
              }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                  <Timer size={13} className="shrink-0 animate-pulse" />
                  <span>{isEn ? "Auto-hide in" : "Réduction auto dans"}</span>
                  <span className="font-mono font-black tabular-nums text-white bg-amber-500/20 px-1.5 py-0.5 rounded-md">
                    {secondsLeft}s
                  </span>
                </span>
                <button
                  type="button"
                  onClick={closePreview}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors hover:text-white active:scale-[0.96]"
                  style={{
                    background: "var(--bg-elevated)",
                    color: "var(--text-secondary)",
                    boxShadow: "0 0 0 1px rgba(255,255,255,0.08)",
                  }}
                >
                  <EyeOff size={12} />
                  <span>{isEn ? "Hide" : "Masquer"}</span>
                </button>
              </div>
              <div className="mt-1.5 h-1 w-full rounded-full overflow-hidden bg-white/10">
                <div
                  className="h-full rounded-full transition-[width] duration-1000 ease-linear"
                  style={{
                    width: `${progressPct}%`,
                    background: "linear-gradient(90deg, #F59E0B 0%, #C9A84C 100%)",
                  }}
                />
              </div>
            </div>

            {children}
          </motion.div>
        ) : (
          <motion.div
            key="preview-beacon"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.22 }}
            className="relative rounded-2xl p-[2px] overflow-hidden"
            style={{
              boxShadow: "0 0 24px rgba(245, 158, 11, 0.32), 0 10px 24px rgba(0, 0, 0, 0.45)",
            }}
          >
            {/* Rotating gyrophare border sweep */}
            <motion.div
              aria-hidden="true"
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 2.6, ease: "linear" }}
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[220%] aspect-square"
              style={{
                background:
                  "conic-gradient(from 0deg, #F59E0B 0deg, #FDE68A 45deg, transparent 110deg, transparent 180deg, #C9A84C 225deg, #FBBF24 270deg, transparent 330deg, transparent 360deg)",
              }}
            />

            {/* Pulsing inner beacon button */}
            <button
              type="button"
              onClick={openPreview}
              className="relative z-10 w-full min-h-14 rounded-[14px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-transform duration-150 ease-out active:scale-[0.96]"
              style={{
                background: "linear-gradient(135deg, #1A1407 0%, #0E0E0E 65%, #191206 100%)",
              }}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl animate-ping bg-amber-400/35"
                  />
                  <Eye size={16} className="relative z-10" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-black text-amber-200 truncate">
                    {label}
                  </span>
                  <span className="block text-[11px] text-amber-100/75">
                    {isEn ? "Tap to show preview & check your details" : "Cliquer pour réafficher l'image & vérifier vos infos"}
                  </span>
                </span>
              </span>
              <span
                className="shrink-0 rounded-full px-3 py-1 text-[11px] font-black text-black animate-pulse"
                style={{ background: "linear-gradient(135deg, #FDE68A 0%, #F59E0B 100%)" }}
              >
                {isEn ? "View →" : "Voir →"}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
