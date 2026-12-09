"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import { IMAGES } from "@/lib/services";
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
  href: string;
  image: string;
};

const WHEEL: WheelDef[] = [
  { id: "cartes", nameKey: "fan.cartes.name", descKey: "fan.cartes.desc", href: "/services/cartes-cadeaux", image: IMAGES.psn },
  { id: "crypto", nameKey: "fan.crypto.name", descKey: "fan.crypto.desc", href: "/services/crypto", image: IMAGES.crypto },
  { id: "paypal", nameKey: "fan.paypal.name", descKey: "fan.paypal.desc", href: "/services/paypal", image: IMAGES.paypal2 },
  { id: "uba", nameKey: "fan.uba.name", descKey: "fan.uba.desc", href: "/services/uba", image: IMAGES.ubaCard },
  { id: "coupons", nameKey: "fan.coupons.name", descKey: "fan.coupons.desc", href: "/services/coupons", image: IMAGES.coupons },
  { id: "transfert", nameKey: "fan.transfert.name", descKey: "fan.transfert.desc", href: "/services/transfert", image: IMAGES.transfer },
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
      style={{ transform: `translate(-50%, -50%) rotate(${index * STEP}deg) translateY(-34cqmin)`, zIndex: active ? 5 : 1 }}
    >
      <motion.button
        type="button"
        style={{ rotate: upright }}
        onClick={onChoose}
        aria-pressed={active}
        aria-label={label}
        animate={{ scale: active ? 1.12 : 0.9 }}
        transition={SPRING}
        className="flex w-[4.6rem] flex-col items-center gap-1 rounded-2xl p-1.5 sm:w-28 sm:p-2"
      >
        <span
          className="relative block aspect-square w-full overflow-hidden rounded-xl"
          style={{
            boxShadow: active
              ? "0 0 0 2px rgba(201,168,76,0.95), 0 0 28px rgba(201,168,76,0.55)"
              : "0 0 0 1px rgba(255,255,255,0.12)",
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
        <span className={`text-center text-[10px] font-black leading-tight sm:text-xs ${active ? "text-[var(--gold)]" : "text-white"}`}>
          {label}
        </span>
      </motion.button>
    </div>
  );
}

export default function ServiceFanHero() {
  const { t } = useLanguage();
  const wheelRef = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, moved: false, startAngle: 0, startRot: 0, cx: 0, cy: 0 });
  const rotation = useMotionValue(0);
  const [selected, setSelected] = useState(0);
  const [muted, setMuted] = useState(true);
  const [mounted, setMounted] = useState(false);
  const mutedRef = useRef(true);
  const ready = useRef(false);
  mutedRef.current = muted;

  useEffect(() => {
    setMounted(true);
  }, []);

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
    if (!node) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const current = rotation.get();
      const target = Math.round((current + Math.sign(event.deltaY) * STEP) / STEP) * STEP;
      animate(rotation, target, SPRING);
    }
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [rotation]);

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
    animate(rotation, -index * STEP, SPRING);
  }

  const current = WHEEL[selected];

  return (
    <section className="relative overflow-hidden px-4 sm:px-6 lg:px-12 pt-10 pb-16 lg:pt-14 lg:pb-24">
      <Image
        src={IMAGES.boutique}
        alt=""
        fill
        priority
        unoptimized
        className="object-cover"
        style={{ objectPosition: "center 30%" }}
      />
      <div className="absolute inset-0 bg-black/80" />

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="mx-auto mb-8 max-w-3xl text-center lg:mb-10">
          <span
            suppressHydrationWarning
            className="mb-5 inline-flex items-center rounded-full px-4 py-2 text-xs font-black"
            style={{ background: "var(--gold)", color: "#0A0A0A" }}
          >
            {t("hero.badge")}
          </span>
          <p className="mb-4 text-xs font-black uppercase tracking-[0.16em]" style={{ color: "var(--gold)" }}>
            {t("u.buy_unavailable_title")}
          </p>
          <h1 className="text-balance text-4xl font-black leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
            {t("hero.h1.1")}
            <br />
            <span style={{ color: "var(--gold)" }}>&amp; crypto</span>
            <br />
            {t("hero.h1.3")}
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-base sm:text-lg" style={{ color: "var(--text-secondary)" }}>
            {t("hero.subtitle")}
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-[640px]">
          <button
            type="button"
            onClick={() => setMuted((value) => !value)}
            aria-pressed={!muted}
            className="absolute right-0 top-0 z-30 rounded-full px-3 py-2 text-xs font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
            style={{ background: "var(--gold)" }}
          >
            {muted ? "Son coupé" : "Son actif"}
          </button>

          <div
            ref={wheelRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="relative mx-auto aspect-square w-full max-w-[560px] touch-none select-none [container-type:size]"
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
              className="pointer-events-none absolute left-1/2 top-1/2 z-20 flex aspect-square w-[30%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
              style={{ background: "#0A0A0A", boxShadow: "0 0 0 1px rgba(201,168,76,0.75), 0 0 48px rgba(201,168,76,0.22)" }}
            >
              <Image
                src={IMAGES.logo}
                alt="CHREOL EMPIRE"
                width={180}
                height={180}
                priority
                unoptimized
                className="h-auto w-[74%] outline outline-1 -outline-offset-1 outline-white/10"
              />
            </div>
          </div>

          <p className="mt-2 text-center text-xs text-white/50">Glissez ou faites défiler pour tourner</p>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={SPRING}
              className="mx-auto mt-4 max-w-sm rounded-3xl px-5 py-4 text-center"
              style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(201,168,76,0.45), 0 16px 40px rgba(0,0,0,0.35)" }}
            >
              <p className="text-balance text-lg font-black text-[var(--gold)]">{t(current.nameKey)}</p>
              <p className="mt-1 text-pretty text-sm text-white/75">{t(current.descKey)}</p>
              <Link
                href={current.href}
                className="mt-4 inline-flex min-h-11 items-center justify-center rounded-2xl bg-[var(--gold)] px-5 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96]"
              >
                Découvrir
              </Link>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row lg:mt-10">
          <Link
            href="/services"
            className="flex items-center justify-center rounded-2xl px-8 py-4 text-base font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
            style={{ background: "var(--gold)" }}
          >
            {t("hero.cta.catalog")}
          </Link>
          <WAPopover
            dropDown
            align="center"
            className="flex items-center justify-center gap-2 rounded-2xl px-8 py-4 text-base font-black text-white transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
            style={{ background: "#25D366" }}
          >
            <Image src={IMAGES.whatsapp} alt="" width={20} height={20} unoptimized className="shrink-0" />
            {t("hero.cta.wa")}
          </WAPopover>
        </div>

        <div className="mt-10 flex flex-wrap justify-center gap-x-10 gap-y-6">
          {STATS.map((stat) => (
            <div key={stat.lk} className="text-center">
              <p className="text-2xl font-black tabular-nums" style={{ color: "var(--gold)" }}>
                {stat.value}
              </p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
                {t(stat.lk)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
