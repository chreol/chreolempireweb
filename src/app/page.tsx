"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { IMAGES, SOCIAL_LINKS } from "@/lib/services";
import WAPopover from "@/components/WAPopover";
import ServiceFanHero from "@/components/ServiceFanHero";
import WelcomeToast from "@/components/WelcomeToast";
import { useLanguage } from "@/contexts/LanguageContext";

const STEPS_DATA = [
  { n: "1", tk: "step.1" },
  { n: "2", tk: "step.2" },
  { n: "3", tk: "step.3" },
  { n: "4", tk: "step.4" },
];

const AVIS = [
  {
    name: "Jean-Paul M.", city: "Douala",     rating: 5, service: "PSN",      source: "Google",
    color: "#003791",
    text: "Code PSN reçu en 20 minutes. Très professionnel et prix compétitif. Je recommande sans hésiter !",
    date: "il y a 2 jours",
  },
  {
    name: "Aminata K.",   city: "Yaoundé",    rating: 5, service: "Crypto",   source: "WhatsApp",
    color: "#9945FF",
    text: "J'ai échangé 100 USDT contre FCFA, taux honnête et virement MTN MoMo instantané. Merci Chreol Empire !",
    date: "il y a 1 semaine",
  },
  {
    name: "Patrick N.",   city: "Bafoussam",  rating: 5, service: "Coupons",  source: "Facebook",
    color: "#25D366",
    text: "Coupon Transcash échangé sans aucun problème. L'équipe répond très vite sur WhatsApp.",
    date: "il y a 3 jours",
  },
  {
    name: "Marie-Claire B.", city: "Douala",  rating: 5, service: "UBA",      source: "Google",
    color: "#8B0000",
    text: "Rechargement de carte UBA rapide et sans complications. Service client au top, je suis très satisfaite.",
    date: "il y a 5 jours",
  },
  {
    name: "Rodrigue E.",  city: "Douala",     rating: 5, service: "PayPal",   source: "WhatsApp",
    color: "#003087",
    text: "Achat de solde PayPal parfait. Taux correct, livraison WhatsApp en moins de 30 min. Fiable !",
    date: "il y a 2 semaines",
  },
  {
    name: "Solange T.",   city: "Limbé",      rating: 5, service: "Factures", source: "Google",
    color: "#FF6B00",
    text: "Paiement de ma facture Eneo en moins de 15 minutes. Je commande ici chaque mois maintenant !",
    date: "il y a 4 jours",
  },
  {
    name: "Kevin A.",     city: "Douala",     rating: 5, service: "PSN",      source: "Google",
    color: "#0066CC",
    text: "FIFA 25 acheté en un clic, code reçu sur WhatsApp en 15 minutes top chrono. Transaction 100% fiable.",
    date: "il y a 6 jours",
  },
  {
    name: "Christelle F.", city: "Yaoundé",  rating: 5, service: "Crypto",   source: "Facebook",
    color: "#26A17B",
    text: "J'avais peur des arnaques mais tout s'est parfaitement passé. 50 USDT convertis, paiement Orange Money immédiat.",
    date: "il y a 3 jours",
  },
  {
    name: "Hervé D.",     city: "Buea",       rating: 5, service: "Cartes",   source: "WhatsApp",
    color: "#C9A84C",
    text: "Steam 50€ pour mon frère en Europe, code valide en 25 minutes. Prix bien meilleur qu'ailleurs. Merci !",
    date: "il y a 1 semaine",
  },
  {
    name: "Sandra M.",    city: "Douala",     rating: 5, service: "PayPal",   source: "Google",
    color: "#1877F2",
    text: "Vente de mes euros PayPal, j'ai reçu mon MTN MoMo rapidement. Taux transparent, aucune mauvaise surprise.",
    date: "il y a 9 jours",
  },
  {
    name: "Blaise K.",    city: "Ngaoundéré", rating: 5, service: "Factures", source: "WhatsApp",
    color: "#229ED9",
    text: "Échange Orange vers MTN effectué en 10 minutes. Service impeccable, je reviendrai certainement.",
    date: "il y a 2 jours",
  },
  {
    name: "Nadège P.",    city: "Douala",     rating: 5, service: "Coupons",  source: "Google",
    color: "#E50914",
    text: "Coupon PCS Mastercard reconnu immédiatement. Aucun problème, service rapide et honnête. 5 étoiles mérités !",
    date: "il y a 5 jours",
  },
];

const SOURCE_ICONS: Record<string, { bg: string; label: string; icon: string; image?: string }> = {
  Google:   { bg: "#EA4335", label: "Google",   icon: "G", image: IMAGES.googleAvis },
  WhatsApp: { bg: "#25D366", label: "WhatsApp", icon: "W" },
  Facebook: { bg: "#1877F2", label: "Facebook", icon: "f" },
};

const TOTAL_AVIS = AVIS.length;

export default function HomePage() {
  const { t, lang } = useLanguage();
  const [howOpen, setHowOpen] = useState(false);
  const [paymentsOpen, setPaymentsOpen] = useState(false);

  /* ── Rotating reviews ── */
  const [visibleIdx, setVisibleIdx] = useState<number[]>([0, 1, 2]);
  const [replacingSlot, setReplacingSlot] = useState<number | null>(null);

  const rotateOne = useCallback(() => {
    setVisibleIdx(prev => {
      const used = new Set(prev);
      const pool = Array.from({ length: TOTAL_AVIS }, (_, i) => i).filter(i => !used.has(i));
      if (pool.length === 0) return prev;
      const newCard = pool[Math.floor(Math.random() * pool.length)];
      const slot    = Math.floor(Math.random() * prev.length);
      setReplacingSlot(slot);
      setTimeout(() => setReplacingSlot(null), 400);
      return prev.map((v, i) => i === slot ? newCard : v);
    });
  }, []);

  useEffect(() => {
    const id = setInterval(rotateOne, 3500);
    return () => clearInterval(id);
  }, [rotateOne]);

  const STEPS = STEPS_DATA.map(s => ({
    ...s,
    title: t(`${s.tk}.title`),
    desc:  t(`${s.tk}.desc`),
  }));

  return (
    <div className="overflow-x-hidden">

      <WelcomeToast />
      <ServiceFanHero />

      {/* ── TRUST BADGES (E-commerce Reassurance Strip) ── */}
      <section className="px-4 sm:px-6 lg:px-12 py-5 sm:py-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { icon: "🔒", title: t("home.trust1.t"), sub: t("home.trust1.s") },
            { icon: "✅", title: t("home.trust2.t"), sub: t("home.trust2.s") },
            { icon: "🏅", title: t("home.trust3.t"), sub: t("home.trust3.s") },
          ].map(b => (
            <div key={b.title} className="flex items-center gap-3.5 p-4 rounded-2xl"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
              <span className="text-2xl shrink-0">{b.icon}</span>
              <div>
                <p className="font-black text-white text-sm">{b.title}</p>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>{b.sub}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── HOW IT WORKS (Compact Bar + Expandable Details) ── */}
      <section className="px-4 sm:px-6 lg:px-12 pb-8 sm:pb-10 max-w-7xl mx-auto">
        <div
          className="rounded-2xl overflow-hidden"
          style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
        >
          <div className="px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: "var(--gold)" }}>
                  {t("home.process")}
                </p>
                <h2 className="text-base sm:text-lg font-black text-white">{t("section.how")}</h2>
              </div>
              <Link
                href="/comment-ca-marche"
                className="lg:hidden text-xs font-bold transition-opacity hover:opacity-75"
                style={{ color: "var(--gold)" }}
              >
                {t("home.full_guide")}
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 lg:max-w-2xl">
              {STEPS.map((s) => (
                <div
                  key={s.n}
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2"
                  style={{ background: "var(--bg-elevated)", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}
                >
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center font-black text-xs shrink-0"
                    style={{ background: "var(--gold)", color: "#0A0A0A" }}
                  >
                    {s.n}
                  </span>
                  <span className="font-bold text-white text-xs truncate">{s.title}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
              <Link
                href="/comment-ca-marche"
                className="hidden lg:inline-block text-xs font-bold transition-opacity hover:opacity-75"
                style={{ color: "var(--gold)" }}
              >
                {t("home.full_guide")}
              </Link>
              <button
                type="button"
                onClick={() => setHowOpen((v) => !v)}
                aria-expanded={howOpen}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-colors hover:text-white active:scale-[0.96]"
                style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              >
                <span>{howOpen ? t("guide.click_close") : t("guide.click_read")}</span>
                <ChevronDown
                  size={14}
                  className="transition-transform duration-200"
                  style={{ color: "var(--gold)", transform: howOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                />
              </button>
            </div>
          </div>

          {howOpen && (
            <div
              className="px-4 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              style={{ background: "var(--bg-elevated)", borderTop: "1px solid var(--border)" }}
            >
              {STEPS.map((s) => (
                <div key={s.n} className="rounded-xl p-3" style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.06)" }}>
                  <p className="font-black text-white text-xs mb-1">{s.n}. {s.title}</p>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>{s.desc}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── AVIS CLIENTS ── */}
      <section className="px-4 sm:px-6 lg:px-12 pb-10 sm:pb-12 max-w-7xl mx-auto">
        <div className="text-center mb-6">
          <p className="text-xs font-black uppercase tracking-widest mb-1.5" style={{ color: "var(--gold)" }}>{t("home.verified_reviews")}</p>
          <h2 className="text-2xl sm:text-3xl font-black text-white mb-3">{t("section.reviews")}</h2>

          {/* Social proof bar */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {/* Google badge */}
            <a href={SOCIAL_LINKS.googleBusiness} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full transition-opacity hover:opacity-80"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <Image src={IMAGES.googleAvis} alt="Google" width={20} height={20} unoptimized className="shrink-0 rounded-sm" />
              <div className="flex items-center gap-0.5">
                {[1,2,3,4,5].map(s => (
                  <svg key={s} width="11" height="11" viewBox="0 0 24 24" fill="#FFC107"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                ))}
              </div>
              <span className="font-black text-xs text-white">4.9</span>
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>{t("home.google_reviews")}</span>
            </a>
            {/* Live indicator */}
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <span className="w-2 h-2 rounded-full shrink-0 animate-pulse" style={{ background: "#25D366" }} />
              <span className="text-xs font-bold text-white">{t("home.happy_clients")}</span>
            </div>
            {/* Years badge */}
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <span className="text-sm">🏅</span>
              <span className="text-xs font-bold text-white">{t("home.years_active")}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <AnimatePresence mode="popLayout">
            {visibleIdx.map((avisI, slot) => {
              const a = AVIS[avisI];
              const initials = a.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
              const src = SOURCE_ICONS[a.source];
              return (
                <motion.div
                  key={`${slot}-${avisI}`}
                  layout
                  initial={{ opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: replacingSlot === slot ? 0.4 : 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.35 }}
                  className="p-5 rounded-2xl flex flex-col gap-3"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
                >
                  {/* Header: avatar + name + source */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Avatar */}
                      <div className="w-10 h-10 rounded-full flex items-center justify-center font-black text-white text-sm shrink-0"
                        style={{ background: a.color }}>
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-black truncate" style={{ color: "var(--text-primary)" }}>{a.name}</p>
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0" style={{ background: "#25D36622", color: "#25D366" }}>✓</span>
                        </div>
                        <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{a.city} · {a.date}</p>
                      </div>
                    </div>
                    {/* Source badge */}
                    <div className="w-6 h-6 rounded-full overflow-hidden flex items-center justify-center font-black text-white text-[11px] shrink-0"
                      style={src.image ? {} : { background: src.bg }} title={src.label}>
                      {src.image
                        ? <Image src={src.image} alt={src.label} width={24} height={24} unoptimized className="w-full h-full object-cover" />
                        : src.icon}
                    </div>
                  </div>

                  {/* Stars */}
                  <div className="flex items-center gap-0.5">
                    {[...Array(a.rating)].map((_, j) => (
                      <svg key={j} width="14" height="14" viewBox="0 0 24 24" fill="#FFC107"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                    ))}
                  </div>

                  {/* Text */}
                  <p className="text-sm leading-relaxed flex-1" style={{ color: "var(--text-secondary)" }}>
                    &ldquo;{a.text}&rdquo;
                  </p>

                  {/* Service badge */}
                  <div className="pt-2" style={{ borderTop: "1px solid var(--border)" }}>
                    <span className="text-[11px] px-2.5 py-1 rounded-full font-bold"
                      style={{ background: "var(--bg-elevated)", color: "var(--gold)" }}>
                      {a.service}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        {/* Voir tous les avis — 3 plateformes */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Google */}
          <a href={SOCIAL_LINKS.googleReview} target="_blank" rel="noopener noreferrer"
            className="group flex items-center gap-4 p-4 rounded-2xl transition-all hover:-translate-y-0.5 hover:shadow-lg"
            style={{ background: "var(--bg-card)", border: "1px solid #EA433530" }}>
            <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
              <Image src={IMAGES.googleAvis} alt="Google" width={48} height={48} unoptimized className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-black text-white text-sm">Google</p>
              <div className="flex items-center gap-1 mt-0.5">
                {[1,2,3,4,5].map(s => (
                  <svg key={s} width="10" height="10" viewBox="0 0 24 24" fill="#FFC107"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                ))}
                <span className="text-[11px] font-black text-white ml-1">4.9</span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>· 127 {t("home.reviews_unit")}</span>
              </div>
            </div>
            <span className="text-xs font-bold shrink-0 transition-colors group-hover:text-white" style={{ color: "var(--text-muted)" }}>→</span>
          </a>

          {/* BusinessList */}
          <a href={SOCIAL_LINKS.businesslist} target="_blank" rel="noopener noreferrer"
            className="group flex items-center gap-4 p-4 rounded-2xl transition-all hover:-translate-y-0.5 hover:shadow-lg"
            style={{ background: "var(--bg-card)", border: "1px solid #2563EB30" }}>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-white text-xl shrink-0"
              style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #2563EB 100%)" }}>
              B
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-black text-white text-sm">BusinessList</p>
              <div className="flex items-center gap-1 mt-0.5">
                {[1,2,3,4,5].map(s => (
                  <svg key={s} width="10" height="10" viewBox="0 0 24 24" fill="#FFC107"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                ))}
                <span className="text-[11px] font-black text-white ml-1">5.0</span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>· 48 {t("home.reviews_unit")}</span>
              </div>
            </div>
            <span className="text-xs font-bold shrink-0 transition-colors group-hover:text-white" style={{ color: "var(--text-muted)" }}>→</span>
          </a>

          {/* Trustpilot */}
          <a href={SOCIAL_LINKS.trustpilot} target="_blank" rel="noopener noreferrer"
            className="group flex items-center gap-4 p-4 rounded-2xl transition-all hover:-translate-y-0.5 hover:shadow-lg"
            style={{ background: "var(--bg-card)", border: "1px solid #00B67A30" }}>
            <div className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-white text-xl shrink-0"
              style={{ background: "linear-gradient(135deg, #00B67A 0%, #007B52 100%)" }}>
              ★
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-black text-white text-sm">Trustpilot</p>
              <div className="flex items-center gap-1 mt-0.5">
                {[1,2,3,4,5].map(s => (
                  <svg key={s} width="10" height="10" viewBox="0 0 24 24" fill="#00B67A"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>
                ))}
                <span className="text-[11px] font-black text-white ml-1">4.8</span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>· 35 {t("home.reviews_unit")}</span>
              </div>
            </div>
            <span className="text-xs font-bold shrink-0 transition-colors group-hover:text-white" style={{ color: "var(--text-muted)" }}>→</span>
          </a>
        </div>
      </section>

      {/* ── PAYMENT METHODS (Clickable Drawer with Mini Logos Preview) ── */}
      <section className="px-4 sm:px-6 lg:px-12 pb-8 sm:pb-10 max-w-7xl mx-auto">
        <div
          className="rounded-2xl overflow-hidden"
          style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
        >
          <button
            type="button"
            onClick={() => setPaymentsOpen((v) => !v)}
            aria-expanded={paymentsOpen}
            className="w-full px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.02] active:scale-[0.99]"
          >
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-white">{t("section.payment")}</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {[
                  { img: IMAGES.mtn, label: "MTN MoMo" },
                  { img: IMAGES.orange, label: "Orange" },
                  { img: IMAGES.paypal, label: "PayPal" },
                  { img: IMAGES.crypto, label: "Crypto" },
                  { img: IMAGES.gimac, label: "GIMAC" },
                ].map((chip) => (
                  <span
                    key={chip.label}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
                    style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", boxShadow: "0 0 0 1px rgba(255,255,255,0.07)" }}
                  >
                    <Image src={chip.img} alt={chip.label} width={14} height={14} unoptimized className="w-3.5 h-3.5 rounded-full object-cover" />
                    <span>{chip.label}</span>
                  </span>
                ))}
                <span className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                  + Iwopay · Express Union · UBA…
                </span>
              </div>
            </div>

            <span className="inline-flex items-center gap-2 shrink-0 text-xs font-black" style={{ color: "var(--gold)" }}>
              <span>{paymentsOpen ? t("guide.click_close") : t("home.see_all")}</span>
              <ChevronDown
                size={16}
                className="transition-transform duration-200"
                style={{ transform: paymentsOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              />
            </span>
          </button>

          {paymentsOpen && (
            <div className="p-4 sm:p-6" style={{ background: "var(--bg-elevated)", borderTop: "1px solid var(--border)" }}>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {([
                  { image: IMAGES.mtn,         label: "MTN MoMo",                   sub: "Mobile Money",             emoji: "📱" },
                  { image: IMAGES.orange,      label: "Orange Money",               sub: "Mobile Money",             emoji: "🟠" },
                  { image: IMAGES.expressUnion, label: "Express Union",             sub: "Mobile Money",             emoji: "💙" },
                  { image: IMAGES.yoomee,       label: "Yoomee Money",              sub: "Mobile Money",             emoji: "💜" },
                  { image: IMAGES.paypal,       label: "PayPal Europe",             sub: t("home.pay.buy_sell"),     emoji: "🅿️" },
                  { image: IMAGES.crypto,       label: t("home.pay.crypto_label"),  sub: "USDT · BTC · TRX",         emoji: "₿" },
                  { image: null,                 label: t("home.pay.bank_label"),   sub: t("home.pay.bank_sub"),     emoji: "🏦" },
                  { image: null,                 label: t("home.pay.cash_label"),   sub: t("home.pay.cash_sub"),     emoji: "💵" },
                  { image: IMAGES.whatsapp,     label: "WhatsApp",                  sub: t("home.pay.wa_sub"),       emoji: "💬" },
                  { image: null,                 label: t("home.pay.fast_label"),   sub: t("home.pay.fast_sub"),     emoji: "💨" },
                  { image: IMAGES.gimac,         label: "Gimac",                     sub: t("home.pay.gimac_sub"),    emoji: "🌍" },
                ] as Array<{ image: string | null; label: string; sub: string; emoji: string }>).map(p => (
                  <div key={p.label} className="flex items-center gap-3 px-4 py-3 rounded-2xl"
                    style={{ background: "var(--bg-card)", boxShadow: "var(--shadow-border)" }}>
                    <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0">
                      {p.image ? (
                        <Image src={p.image} alt={p.label} fill style={{ objectFit: "cover" }}
                          className="outline outline-1 -outline-offset-1 outline-white/10" unoptimized />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center text-xl">{p.emoji}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-white text-sm truncate">{p.label}</p>
                      <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{p.sub}</p>
                    </div>
                  </div>
                ))}
                <Link
                  href="/paiement"
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl transition-opacity hover:opacity-85"
                  style={{ background: "rgba(201,168,76,0.12)", boxShadow: "0 0 0 1px rgba(201,168,76,0.38)" }}
                >
                  <div className="min-w-0">
                    <p className="font-black text-sm truncate" style={{ color: "var(--gold)" }}>{t("home.see_all")}</p>
                    <p className="text-xs truncate text-white/75">Iwopay · GIMAC · Crypto</p>
                  </div>
                  <span className="text-lg shrink-0" style={{ color: "var(--gold)" }}>→</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── CTA WHATSAPP (Compact Conversion Bar) ── */}
      <section className="px-4 sm:px-6 lg:px-12 pb-10 max-w-7xl mx-auto">
        <div
          className="relative rounded-2xl overflow-hidden px-5 py-5 sm:px-7 sm:py-6 flex flex-col lg:flex-row items-center justify-between gap-4"
          style={{ boxShadow: "0 0 0 1px rgba(201,168,76,0.28)" }}
        >
          <div className="absolute inset-0">
            <Image src={IMAGES.banner} alt="" fill style={{ objectFit: "cover", objectPosition: "center" }} unoptimized />
            <div className="absolute inset-0" style={{ background: "rgba(10,10,10,0.82)" }} />
          </div>
          <div className="relative text-center lg:text-left min-w-0">
            <h2 className="text-xl sm:text-2xl font-black text-white">
              💬 {t("section.cta.title")}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: "rgba(255,255,255,0.75)" }}>
              {t("section.cta.sub")}
            </p>
          </div>
          <div className="relative flex flex-col sm:flex-row items-center gap-2.5 shrink-0">
            <WAPopover
              prefill={lang === "en" ? "Hello, I would like to place an order." : "Je souhaite passer une commande."}
              dropDown
              align="center"
              className="w-[220px] sm:w-auto min-h-11 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-black text-white text-xs sm:text-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
              style={{ background: "#25D366" }}
            >
              <Image src={IMAGES.whatsapp} alt="" width={18} height={18} unoptimized className="shrink-0" />
              {t("home.open_wa")}
            </WAPopover>
            <Link
              href="/services"
              className="w-[220px] sm:w-auto min-h-11 inline-flex items-center justify-center px-5 py-2.5 rounded-xl font-black text-xs sm:text-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
              style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", boxShadow: "var(--shadow-border)" }}
            >
              {t("home.view_catalog")}
            </Link>
          </div>
        </div>
      </section>

    </div>
  );
}
