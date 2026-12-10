"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { track } from "@vercel/analytics";
import { motion } from "framer-motion";
import { Eye, EyeOff, ChevronDown } from "lucide-react";
import { COUPON_RATES, MOMO_OPERATORS, IMAGES } from "@/lib/services";
import WAPopover from "@/components/WAPopover";
import RelatedServices from "@/components/RelatedServices";
import { useCart } from "@/contexts/CartContext";
import { useHistory } from "@/contexts/HistoryContext";
import { useToast } from "@/components/Toast";
import { useLanguage } from "@/contexts/LanguageContext";
import FAQ from "@/components/FAQ";
import StepGuide from "@/components/StepGuide";
import { Field } from "@/components/FormField";
import { makeId } from "@/lib/uid";
import OrderSuccessModal from "@/components/checkout/OrderSuccessModal";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import { useAccountContact } from "@/lib/useAccountContact";
import CouponTicketPreview from "@/components/services/CouponTicketPreview";
import MobileAutoHidePreview from "@/components/services/MobileAutoHidePreview";

// FAQ en français pour le JSON-LD SEO
const FAQ_FR = [
  { q: "Comment échanger un coupon Transcash en FCFA au Cameroun ?", a: "Envoyez votre code Transcash sur WhatsApp avec le montant en €. Nous vérifions le code et vous virons le FCFA équivalent au taux de 450 FCFA/€ sur MTN MoMo ou Orange Money en 15 minutes. Minimum 20€ par échange." },
  { q: "Quel est le taux de change PCS Mastercard en FCFA ?", a: "Le taux PCS Mastercard est de 450 FCFA/€ après déduction de la commission de 7%. Formule : (montant − 7%) × 450 FCFA. Exemple : coupon de 100€ → 93€ × 450 = 41 850 FCFA reçus sur votre Mobile Money." },
  { q: "Y a-t-il un minimum pour échanger un coupon au Cameroun ?", a: "Oui, le minimum est de 20€ par transaction. Pas de maximum fixe — des conditions spéciales s'appliquent pour les gros montants (500€ et plus). Contactez-nous via WhatsApp pour les transactions importantes." },
  { q: "Comment recevoir son argent après échange de coupon PCS ?", a: "Par MTN MoMo ou Orange Money dans les 15 à 30 minutes après vérification du code. Pour les montants supérieurs à 500€, un paiement en espèces à notre boutique Vallée 3, Boutiques Deido, Douala est également possible." },
];

const PAGE_FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_FR.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

type CouponType = keyof typeof COUPON_RATES;

export default function CouponsPage() {
  useEffect(() => { track("service_view", { service: "coupons" }); }, []);
  const {
    authenticated,
    sessionUserId,
    accountName,
    accountEmail,
    accountPhone,
    accountDial,
    accountLocalPhone,
    profileSaving,
    persistContact,
  } = useAccountContact();
  const { addItem } = useCart();
  const { addEntry } = useHistory();
  const { showToast } = useToast();
  const { t, lang } = useLanguage();

  const orderIdRef = useRef("");
  const [showModal, setShowModal] = useState(false);
  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);
  const [type, setType]         = useState<CouponType>("pcs");
  const [amount, setAmount]     = useState("");
  const [code, setCode]         = useState("");
  const [nameInput, setNameInput]   = useState<string | null>(null);
  const [momoOp, setMomoOp]     = useState<string | null>(null);
  const [dialInput, setDialInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [errors, setErrors]     = useState<Record<string, string>>({});
  const [showCalc, setShowCalc] = useState(false);
  const [showCode, setShowCode] = useState(true);
  const [howOpen, setHowOpen]   = useState(false);

  const name = nameInput ?? accountName;
  const email = emailInput ?? accountEmail;
  const dialCode = dialInput ?? accountDial;
  const phone = phoneInput ?? accountLocalPhone;
  const currentComposedPhone = phone.trim() ? `${dialCode}${phone.replace(/\D/g, "")}` : "";
  const setName = (val: string) => setNameInput(val);
  const setEmail = (val: string) => setEmailInput(val);
  const setDialCode = (val: string) => setDialInput(val);
  const setPhone = (val: string) => setPhoneInput(val);

  const STEPS_COUPONS = [
    { icon: "🎫", title: t("cp.step1.t"), description: t("cp.step1.d") },
    { icon: "🔑", title: t("cp.step2.t"), description: t("cp.step2.d"), tip: t("cp.step2.tip") },
    { icon: "📱", title: t("cp.step3.t"), description: t("cp.step3.d") },
    { icon: "💬", title: t("cp.step4.t"), description: t("cp.step4.d"), tip: t("cp.step4.tip") },
    { icon: "💰", title: t("cp.step5.t"), description: t("cp.step5.d"), tip: t("cp.step5.tip") },
  ];
  const PAGE_FAQ = [
    { q: t("cp.faq1.q"), a: t("cp.faq1.a") },
    { q: t("cp.faq2.q"), a: t("cp.faq2.a") },
    { q: t("cp.faq3.q"), a: t("cp.faq3.a") },
    { q: t("cp.faq4.q"), a: t("cp.faq4.a") },
  ];

  function formatTranscash(raw: string): string {
    const digits = raw.replace(/\D/g, "").slice(0, 12);
    return digits.replace(/(.{4})(?=.)/g, "$1-");
  }

  const rate       = COUPON_RATES[type];
  const numAmt     = parseFloat(amount) || 0;
  const commission = rate.commission > 0 ? numAmt * rate.commission / 100 : 0;
  const netAmt     = numAmt - commission;
  const fcfaResult = Math.round(netAmt * rate.rate);

  function validate() {
    const e: Record<string, string> = {};
    if (!amount || numAmt <= 0) { e.amount = t("err.amount_required"); }
    else if (numAmt < 20)       { e.amount = t("cp.min20"); }
    const codeDigits = code.replace(/\D/g, "");
    if (!code.trim()) e.code = t("cp.code_required");
    else if (type === "transcash" && codeDigits.length !== 12) e.code = t("cp.code12");
    else if (type === "pcs" && code.trim().length !== 10)       e.code = t("cp.code10");
    if (!name.trim()) e.name = t("err.name_required");
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = t("err.email_valid");
    if (!momoOp) e.momoOp = "Opérateur de paiement requis";
    const phoneD = phone.replace(/\D/g, "");
    const minLen = dialCode === "+237" ? 9 : 6;
    if (phoneD.length < minLen) e.phone = dialCode === "+237" ? t("err.phone_invalid") : t("cp.phone_short");
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const codeOut = type === "transcash" ? code.replace(/\D/g, "") : code.trim();

  function buildDetails() {
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const typeName = type === "pcs" ? "PCS Mastercard" : "Transcash";
    return `${typeName} ${amount}€ | Code : ${codeOut}\n${op} ${dialCode} ${phone} | Nom : ${name}`;
  }

  function buildMsgPlain() {
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const typeName = type === "pcs" ? "PCS Mastercard" : "Transcash";
    const ref = orderIdRef.current ? `#${orderIdRef.current.slice(-10).toUpperCase()}` : "";
    return `🎫 ÉCHANGE COUPON${ref ? ` — Réf ${ref}` : ""}\nType : ${typeName}\nValeur : ${amount}€\nCode : ${codeOut}\nCommission : ${rate.commission}%\nÀ recevoir : ${fcfaResult.toLocaleString("fr-FR")} FCFA\n\n💰 Réception MoMo\nOpérateur : ${op}\nNuméro : ${dialCode} ${phone}\nNom : ${name}`;
  }

  function sendNotification() {
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const typeName = type === "pcs" ? "PCS Mastercard" : "Transcash";
    const id = makeId(`coupon-${type}`);
    orderIdRef.current = id;
    setSubmittedOrderId(id);
    const fullPhone = `${dialCode}${phone}`;
    void persistContact({ name, email, phone: fullPhone, syncProfile });
    fetch("/api/notify-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: id,
        userId: sessionUserId,
        clientName: name,
        clientEmail: email.toLowerCase().trim(),
        clientPhone: fullPhone,
        paymentMethod: op,
        items: [{
          name: `Échange ${typeName}`,
          qty: 1,
          price: fcfaResult,
          amount: `${amount}€ → ${fcfaResult.toLocaleString("fr-FR")} FCFA`,
          details: buildDetails(),
        }],
        total: fcfaResult,
        coupon_type: type,
        coupon_value_eur: amount,
        coupon_code: codeOut,
        payout_operator: op,
        payout_phone: fullPhone,
        sourceUrl: window.location.href,
      }),
    }).catch(() => {});
  }

  function handleAddToCart() {
    if (!validate()) { showToast(t("err.fix_before_cart"), "error"); return; }
    void persistContact({ name, email, phone: `${dialCode}${phone}`, syncProfile });
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    addItem({
      id: makeId(`coupon-${type}`),
      cardName: `Échange ${type === "pcs" ? "PCS Mastercard" : "Transcash"}`,
      amount: `${amount}€ → ${fcfaResult.toLocaleString("fr-FR")} FCFA via ${op}`,
      price: fcfaResult,
      type: "sell",
      details: buildDetails(),
    });
    addEntry({
      service: `Coupons — ${type === "pcs" ? "PCS Mastercard" : "Transcash"}`,
      details: `${amount}€ → ${fcfaResult.toLocaleString("fr-FR")} FCFA`,
      amount: fcfaResult,
      currency: "FCFA",
      status: "pending",
    });
    showToast(t("toast.added_cart"), "success");
  }


  const inputCls  = "w-full px-4 py-3 rounded-2xl text-white text-sm outline-none";
  const inputBase = { background: "var(--bg-elevated)", border: "1px solid var(--border)" };
  const inputErr  = { ...inputBase, borderColor: "#EF4444" };

  return (
    <div className="max-w-xl lg:max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: "var(--text-muted)" }}>
        <a href="/services" className="hover:text-white transition-colors">{t("nav.services")}</a>
        <span>›</span>
        <span style={{ color: "var(--gold)" }}>{t("cp.breadcrumb")}</span>
      </div>

      <h1 className="text-3xl font-black text-white mb-1">{t("p.coupons.title")}</h1>
      <p className="text-sm mb-8" style={{ color: "var(--text-secondary)" }}>
        {t("p.coupons.sub")}
      </p>

      {/* Type selector */}
      <div className="grid grid-cols-2 gap-3 mb-8">
        {(Object.entries(COUPON_RATES) as [CouponType, typeof COUPON_RATES.pcs][]).map(([k, r]) => (
          <button
            key={k}
            onClick={() => { setType(k); setCode(""); setErrors({}); }}
            className="p-4 rounded-2xl text-left transition-all"
            style={{
              background: type === k ? "#1B5E20" + "44" : "var(--bg-card)",
              border: `2px solid ${type === k ? "#25D366" : "var(--border)"}`,
            }}
          >
            <p className="font-black text-white text-sm">{k === "pcs" ? "PCS Mastercard" : "Transcash"}</p>
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              {r.rate} FCFA/€ · {r.commission > 0 ? `${r.commission}% commission` : t("common.commission_0")}
            </p>
            <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>
              Code : {r.codeLength} {r.codeType === "alphanumérique" ? "chars" : (lang === "en" ? "digits" : "chiffres")}
            </p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 order-1 lg:order-2 lg:sticky lg:top-24">
        <MobileAutoHidePreview label={`Aperçu ticket ${type === "pcs" ? "PCS Mastercard" : "Transcash"}`}>
          <CouponTicketPreview
            type={type}
            amount={amount}
            code={code}
            showCode={showCode}
            commissionPct={rate.commission}
            rateFcfa={rate.rate}
          />
        </MobileAutoHidePreview>
      </div>

      <div className="lg:col-span-7 order-2 lg:order-1">
      <div className="flex flex-col gap-5">
        <Field label={t("cp.value")} error={errors.amount}>
          <input
            type="number" min="20" placeholder="ex: 50"
            value={amount}
            autoFocus
            onChange={e => { setAmount(e.target.value); setErrors(p => ({ ...p, amount: "" })); setShowCalc(false); }}
            className={inputCls} style={errors.amount ? inputErr : inputBase}
          />
        </Field>

        {/* Tableau de calcul — toggleable */}
        {numAmt >= 20 && (
          <div>
            <button
              type="button"
              onClick={() => setShowCalc(v => !v)}
              className="flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-xl transition-all"
              style={{ background: showCalc ? "#1B5E2022" : "var(--bg-card)", border: "1px solid #25D36633", color: "#25D366" }}
            >
              {showCalc ? t("cp.hide_calc") : t("cp.show_calc")}
            </button>
            {showCalc && (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                className="rounded-2xl p-4 mt-2"
                style={{ background: "#1B5E2022", border: "1px solid #25D36644" }}
              >
                <p className="text-xs font-black uppercase tracking-wider mb-3" style={{ color: "#25D366" }}>
                  {t("common.calc_table")}
                </p>
                <div className="flex flex-col">
                  {[
                    [t("cp.coupon_value"), `${numAmt}€`],
                    ...(rate.commission > 0
                      ? [
                        [t("cp.commission_lbl", { type: type.toUpperCase(), pct: rate.commission }), `− ${commission.toFixed(2)}€`],
                        [t("cp.net_value"), `${netAmt.toFixed(2)}€`],
                      ]
                      : [["Commission", "0€ (0%)"]]),
                    [t("cp.exch_rate"), `${rate.rate} FCFA/€`],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between items-center py-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <span className="text-xs" style={{ color: "var(--text-muted)" }}>{label}</span>
                      <span className="text-sm font-bold text-white tabular-nums">{value}</span>
                    </div>
                  ))}
                  <div className="flex justify-between items-center pt-3 mt-1">
                    <span className="text-xs font-black uppercase tracking-wider" style={{ color: "#25D366" }}>{t("common.you_receive")}</span>
                    <span className="text-xl font-black tabular-nums" style={{ color: "var(--gold)" }}>
                      {fcfaResult.toLocaleString("fr-FR")} FCFA
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        )}

        <Field label={type === "pcs" ? t("cp.code_pcs") : t("cp.code_transcash")} error={errors.code}>
          <div className="relative">
            <input
              type={!showCode ? "password" : type === "transcash" ? "tel" : "text"}
              inputMode={type === "transcash" ? "numeric" : undefined}
              placeholder={type === "pcs" ? "XXXXXXXXXX" : "XXXX-XXXX-XXXX"}
              value={code}
              maxLength={type === "transcash" ? 14 : 10}
              onChange={e => {
                if (type === "transcash") {
                  setCode(formatTranscash(e.target.value));
                } else {
                  setCode(e.target.value.toUpperCase());
                }
                setErrors(p => ({ ...p, code: "" }));
              }}
              className={`${inputCls} pr-12 font-mono`}
              style={errors.code ? inputErr : inputBase}
            />
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              aria-label={showCode ? "Masquer le code du coupon" : "Afficher le code du coupon"}
              title={showCode ? "Masquer le code" : "Afficher le code"}
              className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/10 hover:text-[var(--gold)] active:scale-[0.96]"
            >
              {showCode ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>

        <Field label={t("cp.beneficiary")} error={errors.name}>
          <input type="text" placeholder={t("f.fullname.ph")} value={name}
            onChange={e => { setName(e.target.value); setErrors(p => ({ ...p, name: "" })); }}
            className={inputCls} style={errors.name ? inputErr : inputBase}
          />
        </Field>

        <Field label={t("f.email")} error={errors.email}>
          <input type="email" placeholder={t("f.email.ph")} value={email}
            onChange={e => { setEmail(e.target.value); setErrors(p => ({ ...p, email: "" })); }}
            className={inputCls} style={errors.email ? inputErr : inputBase}
          />
        </Field>

        <Field label={t("f.momo_receive")} error={errors.phone}>
          <div className="flex flex-col gap-2">
            {/* Tous les opérateurs — grille 2×2 */}
            <div className="grid grid-cols-2 gap-2">
              {MOMO_OPERATORS.map(o => (
                <button type="button" key={o.id} onClick={() => { setMomoOp(o.id); setErrors(p => ({ ...p, momoOp: "" })); }}
                  className="flex items-center gap-2 p-2.5 rounded-xl transition-all"
                  style={{ background: momoOp === o.id ? o.color + "20" : "var(--bg-card)", border: `2px solid ${momoOp === o.id ? o.color : "var(--border)"}` }}>
                  {o.image ? (
                    <div className="relative w-7 h-7 rounded-lg overflow-hidden shrink-0">
                      <Image src={o.image} alt={o.name} fill style={{ objectFit: "cover" }} unoptimized />
                    </div>
                  ) : (
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-white text-[11px] shrink-0" style={{ background: o.color }}>
                      {o.name.slice(0, 1)}
                    </div>
                  )}
                  <span className="text-xs font-bold leading-tight truncate" style={{ color: momoOp === o.id ? o.color : "var(--text-secondary)" }}>{o.name}</span>
                </button>
              ))}
            </div>
            {errors.momoOp && <p className="text-xs font-semibold" style={{ color: "#EF4444" }}>{errors.momoOp}</p>}
            {/* Numéro avec indicatif libre */}
            <div className="flex gap-2">
              <input
                type="text"
                value={dialCode}
                onChange={e => {
                  let v = e.target.value.replace(/[^0-9+]/g, "");
                  if (!v.startsWith("+")) v = "+" + v;
                  setDialCode(v.slice(0, 5));
                }}
                placeholder="+237"
                maxLength={5}
                className="px-3 py-3 rounded-2xl text-sm font-bold text-center outline-none w-20 shrink-0"
                style={{ background: "var(--bg-elevated)", border: "2px solid var(--gold)", color: "var(--text-primary)" }}
              />
              <input
                type="tel"
                placeholder={dialCode === "00" ? "2376XXXXXXXX" : t("pp.your_number")}
                value={phone}
                maxLength={dialCode === "+237" ? 9 : 15}
                onChange={e => { setPhone(e.target.value.replace(/\D/g, "")); setErrors(p => ({ ...p, phone: "" })); }}
                className="flex-1 px-4 py-3 rounded-2xl text-white text-sm outline-none"
                style={errors.phone ? inputErr : inputBase}
              />
            </div>
            <PhoneVerifyNotice
              currentPhone={currentComposedPhone}
              accountPhone={accountPhone}
              authenticated={authenticated}
              syncToProfile={syncProfile}
              onSyncToProfileChange={setSyncProfile}
              saving={profileSaving}
              savedFeedback={profileSavedToast}
              onSaveNow={() => {
                if (!currentComposedPhone) return;
                void persistContact({ name, email, phone: currentComposedPhone, syncProfile: true }).then((ok) => {
                  if (ok) {
                    setProfileSavedToast(true);
                    setTimeout(() => setProfileSavedToast(false), 3000);
                  }
                });
              }}
            />
          </div>
        </Field>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-3 mt-8">
        <button
          onClick={handleAddToCart}
          className="w-full py-4 rounded-full font-black text-black text-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
          style={{ background: "var(--gold)" }}
        >
          {t("btn.add_to_cart")}
        </button>
        <WAPopover
          onBeforeOpen={() => { const ok = validate(); if (!ok) { showToast(t("err.fix"), "error"); return false; } sendNotification(); return true; }}
          onAfterSend={() => setShowModal(true)}
          getMsg={buildMsgPlain}
          prefillPrenom={name}
          className="w-full py-3 rounded-full font-black text-white text-sm flex items-center justify-center gap-2 transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
          style={{ background: "#25D366" }}
        >
          <Image src={IMAGES.whatsapp} alt="" width={20} height={20} unoptimized className="shrink-0" />
          {t("cp.wa_start")}
        </WAPopover>
      </div>
      </div>
      </div>

      <div className="mt-8 rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <button
          type="button"
          onClick={() => setHowOpen((v) => !v)}
          aria-expanded={howOpen}
          className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-white/[0.03]"
        >
          <span className="font-bold text-white text-sm">{t("cp.how_title")}</span>
          <ChevronDown
            size={18}
            className="shrink-0 transition-transform duration-200"
            style={{ color: "var(--gold)", transform: howOpen ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        </button>
        {howOpen && (
          <div className="px-5 pb-5 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
            {[t("cp.how_1"), t("cp.how_2"), t("cp.how_3"), t("cp.how_4")].map((s, i) => (
              <div key={i} className="flex items-start gap-3 text-xs mb-3 last:mb-0" style={{ color: "var(--text-secondary)" }}>
                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0" style={{ background: "var(--gold)", color: "#0A0A0A" }}>
                  {i + 1}
                </span>
                {s}
              </div>
            ))}
          </div>
        )}
      </div>
      <StepGuide title={t("cp.guide_title")} steps={STEPS_COUPONS} />
      <FAQ items={PAGE_FAQ} />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(PAGE_FAQ_SCHEMA) }} />
      <RelatedServices current="coupons" />
      <OrderSuccessModal
        open={showModal}
        orderId={submittedOrderId}
        onClose={() => setShowModal(false)}
      />
    </div>
  );
}
