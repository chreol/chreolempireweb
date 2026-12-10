"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import { LayoutGrid, Disc3, Volume2, VolumeX } from "lucide-react";
import { IMAGES, SERVICE_STOCK } from "@/lib/services";
import WAPopover from "@/components/WAPopover";
import { useLanguage } from "@/contexts/LanguageContext";

const STATS = [
  { value: "500+", lk: "hero.stat.clients" },
  { value: "0%", lk: "hero.stat.commission" },
  { value: "15 min", lk: "hero.stat.delay" },
  { value: "7j/7", lk: "hero.stat.support" },
] as const;

type WheelDef = {
  id: string;
  nameKey: string;
  descKey: string;
  priceKey: string;
  href: string;
  image: string;
  stockId: string;
  emoji: string;
  color: string;
};

const WHEEL: WheelDef[] = [
  { id: "cartes",    nameKey: "fan.cartes.name",    descKey: "fan.cartes.desc",    priceKey: "fan.cartes.price",    href: "/services/cartes-cadeaux", image: IMAGES.psn,        stockId: "cartes-cadeaux", emoji: "🎮", color: "#C9A84C" },
  { id: "crypto",    nameKey: "fan.crypto.name",    descKey: "fan.crypto.desc",    priceKey: "fan.crypto.price",    href: "/services/crypto",         image: IMAGES.cryptoMomo, stockId: "crypto",         emoji: "₿",  color: "#26A17B" },
  { id: "paypal",    nameKey: "fan.paypal.name",    descKey: "fan.paypal.desc",    priceKey: "fan.paypal.price",    href: "/services/paypal",         image: IMAGES.paypal2,    stockId: "paypal",         emoji: "💸", color: "#003087" },
  { id: "uba",       nameKey: "fan.uba.name",       descKey: "fan.uba.desc",       priceKey: "fan.uba.price",       href: "/services/uba",            image: IMAGES.ubaCard,    stockId: "uba",            emoji: "💳", color: "#D6001C" },
  { id: "coupons",   nameKey: "fan.coupons.name",   descKey: "fan.coupons.desc",   priceKey: "fan.coupons.price",   href: "/services/coupons",        image: IMAGES.coupons,    stockId: "coupons",        emoji: "🎫", color: "#25D366" },
  { id: "transfert", nameKey: "fan.transfert.name", descKey: "fan.transfert.desc", priceKey: "fan.transfert.price", href: "/services/transfert",      image: IMAGES.transfer,   stockId: "transfert",      emoji: "🌍", color: "#FF6B00" },
  { id: "factures",  nameKey: "fan.factures.name",  descKey: "fan.factures.desc",  priceKey: "fan.factures.price",  href: "/services/factures",       image: IMAGES.factures,   stockId: "factures",       emoji: "🔄", color: "#F59E0B" },
];

const STEP = 360 / WHEEL.length;
const SPRING = { type: "spring" as const, duration: 0.45, bounce: 0 };

let audioCtx: AudioContext | null = null;

function playTick() {
  if (typeof window === "undefined") return;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === "suspended") void audioCtx.resume();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(740, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.05, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.08);
}

function modIndex(rotation: number) {
  const raw = Math.round(-rotation / STEP);
  return ((raw % WHEEL.length) + WHEEL.length) % WHEEL.length;
}

function WheelCard({
  service,
  index,
  rotation,
  active,
  label,
  onChoose,
}: {
  service: WheelDef;
  index: number;
  rotation: MotionValue<number>;
  active: boolean;
  label: string;
  onChoose: () => void;
}) {
  const upright = useTransform(rotation, (value) => -(value + index * STEP));
  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{ transform: `translate(-50%, -50%) rotate(${index * STEP}deg) translateY(-35cqmin)`, zIndex: active ? 5 : 1 }}
    >
      <motion.button
        type="button"
        style={{ rotate: upright }}
        onClick={onChoose}
        aria-pressed={active}
        aria-label={label}
        animate={{ scale: active ? 1.12 : 0.88 }}
        transition={SPRING}
        className="flex w-[4.1rem] flex-col items-center gap-1 rounded-2xl p-1 sm:w-24 sm:p-1.5"
      >
        <span
          className="relative block aspect-square w-full overflow-hidden rounded-xl"
          style={{
            boxShadow: active
              ? "0 0 0 2px rgba(201,168,76,0.95), 0 0 24px rgba(201,168,76,0.55)"
              : "0 0 0 1px rgba(255,255,255,0.14)",
          }}
        >
          {service.image && (
            <Image
              src={service.image}
              alt=""
              fill
              unoptimized
              className="object-cover outline outline-1 -outline-offset-1 outline-white/10"
            />
          )}
          <span className="absolute inset-0 bg-black/35" />
        </span>
        <span className={`text-center text-[10px] font-black leading-tight sm:text-[11px] ${active ? "text-[var(--gold)]" : "text-white"}`}>
          {label}
        </span>
      </motion.button>
    </div>
  );
}

const emptySubscribe = () => () => {};

export default function ServiceFanHero() {
  const { t, lang } = useLanguage();
  const wheelRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, moved: false, startAngle: 0, startRot: 0, cx: 0, cy: 0 });
  const rotation = useMotionValue(0);
  const [selected, setSelected] = useState(0);
  const [muted, setMuted] = useState(true);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [view, setView] = useState<"wheel" | "grid">("wheel");
  const mutedRef = useRef(true);
  const ready = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    const stop = rotation.on("change", (value) => {
      const next = modIndex(value);
      setSelected((current) => (current === next ? current : next));
    });
    return stop;
  }, [rotation]);

  useEffect(() => {
    if (!ready.current) {
      ready.current = true;
      return;
    }
    if (!mutedRef.current) playTick();
  }, [selected]);

  useEffect(() => {
    const node = wheelRef.current;
    if (!node || view !== "wheel") return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const current = rotation.get();
      const target = Math.round((current + Math.sign(event.deltaY) * STEP) / STEP) * STEP;
      animate(rotation, target, SPRING);
    }
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [rotation, view]);

  function pointerAngle(event: ReactPointerEvent) {
    return Math.atan2(event.clientY - drag.current.cy, event.clientX - drag.current.cx);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = {
      active: true,
      moved: false,
      startAngle: 0,
      startRot: rotation.get(),
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    };
    drag.current.startAngle = pointerAngle(event);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current.active) return;
    const next = pointerAngle(event);
    let delta = ((next - drag.current.startAngle) * 180) / Math.PI;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    if (Math.abs(delta) > 3) drag.current.moved = true;
    rotation.set(drag.current.startRot + delta);
  }

  function onPointerUp() {
    if (!drag.current.active) return;
    drag.current.active = false;
    const snapped = Math.round(rotation.get() / STEP) * STEP;
    animate(rotation, snapped, SPRING);
  }

  function focusIndex(index: number) {
    if (drag.current.moved) return;
    setSelected(index);
    animate(rotation, -index * STEP, SPRING);
  }

  const current = WHEEL[selected];
  const currentName = t(current.nameKey);
  const currentWaPrefill =
    lang === "en"
      ? `Hello, I would like to order: ${currentName}. Can you help me?`
      : `Bonjour, je voudrais commander : ${currentName}. Pouvez-vous m'aider ?`;

  return (
    <section className="relative overflow-hidden px-4 sm:px-6 lg:px-12 pt-6 pb-8 lg:pt-10 lg:pb-12">
      <Image
        src={IMAGES.boutique}
        alt=""
        fill
        priority
        unoptimized
        className="object-cover"
        style={{ objectPosition: "center 30%" }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,10,10,0.84) 0%, rgba(10,10,10,0.88) 70%, rgba(10,10,10,0.98) 100%)",
        }}
      />

      <div className="relative z-10 mx-auto max-w-7xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        {/* LEFT COLUMN: Editorial Hero + CTAs + Metrics */}
        <div className="lg:col-span-5 text-center lg:text-left">
          <span
            suppressHydrationWarning
            className="mb-4 inline-flex items-center rounded-full px-4 py-1.5 text-xs font-black"
            style={{ background: "var(--gold)", color: "#0A0A0A" }}
          >
            {t("hero.badge")}
          </span>
          <p className="mb-3 text-xs font-black uppercase tracking-[0.14em]" style={{ color: "var(--gold)" }}>
            {t("u.buy_unavailable_title")}
          </p>
          <h1 className="text-balance text-3xl font-black leading-[1.06] tracking-tight text-white sm:text-4xl xl:text-5xl">
            {t("hero.h1.1")}
            <br />
            <span style={{ color: "var(--gold)" }}>&amp; crypto</span>
            <br />
            {t("hero.h1.3")}
          </h1>
          <p className="mx-auto lg:mx-0 mt-4 max-w-xl text-pretty text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {t("hero.subtitle")}
          </p>

          <div className="mt-6 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center lg:items-start xl:items-center justify-center lg:justify-start gap-3">
            <Link
              href="/services"
              className="w-[248px] sm:w-auto min-h-12 flex items-center justify-center rounded-2xl px-6 py-3.5 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
              style={{ background: "var(--gold)" }}
            >
              {t("hero.cta.catalog")}
            </Link>
            <WAPopover
              dropDown
              align="center"
              className="w-[248px] sm:w-auto min-h-12 flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-black text-white transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
              style={{ background: "#25D366" }}
            >
              <Image src={IMAGES.whatsapp} alt="" width={18} height={18} unoptimized className="shrink-0" />
              {t("hero.cta.wa")}
            </WAPopover>
          </div>

          <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
            {STATS.map((stat) => (
              <div
                key={stat.lk}
                className="rounded-2xl px-4 py-3 text-center lg:text-left"
                style={{
                  background: "rgba(18,18,18,0.82)",
                  boxShadow: "0 0 0 1px rgba(255,255,255,0.08)",
                }}
              >
                <p className="text-xl font-black tabular-nums" style={{ color: "var(--gold)" }}>
                  {stat.value}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                  {t(stat.lk)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: Nos Services — Interactive Hub (7 services, zero duplication) */}
        <div
          id="nos-services"
          className="lg:col-span-7 rounded-3xl p-4 sm:p-6"
          style={{
            background: "rgba(14,14,14,0.82)",
            backdropFilter: "blur(12px)",
            boxShadow: "0 0 0 1px rgba(201,168,76,0.22), 0 24px 48px rgba(0,0,0,0.45)",
          }}
        >
          {/* Top Bar: Title + View Switch + Sound */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest" style={{ color: "var(--gold)" }}>
                {t("hero.services_hub")}
              </p>
              <h2 className="text-xl sm:text-2xl font-black text-white">{t("section.services")}</h2>
            </div>

            <div className="flex items-center gap-2">
              {view === "wheel" && (
                <button
                  type="button"
                  onClick={() => setMuted((value) => !value)}
                  aria-pressed={!muted}
                  title={muted ? t("hero.sound_off") : t("hero.sound_on")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
                  style={{
                    background: muted ? "rgba(255,255,255,0.08)" : "var(--gold)",
                    color: muted ? "var(--text-secondary)" : "#0A0A0A",
                  }}
                >
                  {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  <span className="hidden sm:inline">{muted ? t("hero.sound_off") : t("hero.sound_on")}</span>
                </button>
              )}

              <div
                className="flex items-center gap-1 rounded-full p-1"
                style={{ background: "rgba(255,255,255,0.06)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
              >
                <button
                  type="button"
                  onClick={() => setView("wheel")}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black transition-[background-color,color] duration-150"
                  style={{
                    background: view === "wheel" ? "var(--gold)" : "transparent",
                    color: view === "wheel" ? "#0A0A0A" : "var(--text-secondary)",
                  }}
                >
                  <Disc3 size={13} />
                  <span>{t("hero.view_wheel")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setView("grid")}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black transition-[background-color,color] duration-150"
                  style={{
                    background: view === "grid" ? "var(--gold)" : "transparent",
                    color: view === "grid" ? "#0A0A0A" : "var(--text-secondary)",
                  }}
                >
                  <LayoutGrid size={13} />
                  <span>{t("hero.view_grid")}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick-access pills for all 7 services */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {WHEEL.map((svc, idx) => {
              const active = view === "wheel" && idx === selected;
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => {
                    if (view === "grid") setView("wheel");
                    drag.current.moved = false;
                    focusIndex(idx);
                  }}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                  style={{
                    background: active ? "var(--gold)" : "rgba(255,255,255,0.06)",
                    color: active ? "#0A0A0A" : "var(--text-secondary)",
                    boxShadow: active ? "none" : "0 0 0 1px rgba(255,255,255,0.08)",
                  }}
                >
                  <span>{svc.emoji}</span>
                  <span>{t(svc.nameKey)}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {view === "wheel" ? (
              <motion.div
                key="hub-wheel"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                <div
                  ref={wheelRef}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  className="relative mx-auto aspect-square w-full max-w-[350px] sm:max-w-[385px] touch-none select-none [container-type:size]"
                  style={{ cursor: "grab" }}
                >
                  {mounted && (
                    <motion.div className="absolute inset-0" style={{ rotate: rotation }}>
                      {WHEEL.map((service, index) => (
                        <WheelCard
                          key={service.id}
                          service={service}
                          index={index}
                          rotation={rotation}
                          active={index === selected}
                          label={t(service.nameKey)}
                          onChoose={() => focusIndex(index)}
                        />
                      ))}
                    </motion.div>
                  )}

                  <div
                    className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex aspect-square w-[28%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
                    style={{ background: "#0A0A0A", boxShadow: "0 0 0 1px rgba(201,168,76,0.75), 0 0 42px rgba(201,168,76,0.22)" }}
                  >
                    <Image
                      src={IMAGES.logo}
                      alt="CHREOL EMPIRE"
                      width={160}
                      height={160}
                      priority
                      unoptimized
                      className="h-auto w-[74%] outline outline-1 -outline-offset-1 outline-white/10"
                    />
                  </div>
                </div>

                <p className="mt-1 text-center text-[11px] text-white/50">{t("hero.wheel_hint")}</p>

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={current.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={SPRING}
                    className="mt-3 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(201,168,76,0.42), 0 14px 32px rgba(0,0,0,0.35)" }}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl outline outline-1 -outline-offset-1 outline-white/10">
                        <Image src={current.image} alt={currentName} fill unoptimized className="object-cover" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-black text-[var(--gold)]">{currentName}</p>
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums"
                            style={{ background: "rgba(201,168,76,0.16)", color: "#FDE68A" }}
                          >
                            {t(current.priceKey)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-pretty text-xs text-white/75">{t(current.descKey)}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={current.href}
                        className="flex-1 sm:flex-none inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--gold)] px-4 text-xs font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96]"
                      >
                        {t("hero.discover")}
                      </Link>
                      <WAPopover
                        prefill={currentWaPrefill}
                        className="w-11 h-11 rounded-xl flex items-center justify-center transition-opacity hover:opacity-85 shrink-0 active:scale-[0.96]"
                        style={{ background: "#25D366" }}
                      >
                        <Image src={IMAGES.whatsapp} alt="WhatsApp" width={20} height={20} unoptimized />
                      </WAPopover>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            ) : (
              <motion.div
                key="hub-grid"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                {WHEEL.map((s) => {
                  const title = t(s.nameKey);
                  const desc = t(s.descKey);
                  const price = t(s.priceKey);
                  const inStock = SERVICE_STOCK[s.stockId]?.inStock !== false;
                  return (
                    <div
                      key={s.id}
                      className="group rounded-2xl overflow-hidden flex flex-col justify-between p-3.5 transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5"
                      style={{
                        background: "#121212",
                        boxShadow: `0 0 0 1px ${s.color}38`,
                      }}
                    >
                      <Link href={s.href} className="flex items-start gap-3">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl outline outline-1 -outline-offset-1 outline-white/10">
                          <Image src={s.image} alt={title} fill unoptimized className="object-cover transition-transform duration-300 group-hover:scale-105" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-black text-white text-sm truncate">{s.emoji} {title}</p>
                          </div>
                          <span
                            className="inline-block mt-1 rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums"
                            style={{ background: "rgba(201,168,76,0.16)", color: "var(--gold)" }}
                          >
                            {price}
                          </span>
                          <p className="text-[11px] mt-1 line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                            {desc}
                          </p>
                        </div>
                      </Link>

                      <div className="mt-3 flex items-center gap-2 pt-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                        <Link
                          href={s.href}
                          className="flex-1 min-h-9 flex items-center justify-center rounded-xl text-xs font-black transition-opacity hover:opacity-85 active:scale-[0.96]"
                          style={{ background: "var(--bg-elevated)", color: "var(--text-primary)" }}
                        >
                          {t("hero.view_btn")}
                        </Link>
                        {inStock ? (
                          <WAPopover
                            prefill={
                              lang === "en"
                                ? `Hello, I would like to order: ${title}. Can you help me?`
                                : `Bonjour, je voudrais commander : ${title}. Pouvez-vous m'aider ?`
                            }
                            className="w-9 h-9 rounded-xl flex items-center justify-center transition-opacity hover:opacity-85 shrink-0 active:scale-[0.96]"
                            style={{ background: "#25D366" }}
                          >
                            <Image src={IMAGES.whatsapp} alt="WhatsApp" width={18} height={18} unoptimized />
                          </WAPopover>
                        ) : (
                          <WAPopover
                            prefill={`Bonjour, je souhaite être averti dès que le service "${title}" sera à nouveau disponible.`}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-sm transition-opacity hover:opacity-85 shrink-0"
                            style={{ background: "var(--bg-elevated)", border: "1px solid #FFC10755" }}
                          >
                            🔔
                          </WAPopover>
                        )}
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
