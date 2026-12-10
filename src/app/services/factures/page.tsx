"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { track } from "@vercel/analytics";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowDown, ArrowLeftRight, FileText, Hash, Phone, Receipt, Tv } from "lucide-react";
import { FACTURE_BILLERS, FACTURE_COMMISSION, MOMO_OPERATORS, IMAGES, collectionFee, collectionFeeLabel } from "@/lib/services";
import WAPopover from "@/components/WAPopover";
import PaymentMethodSelector, { PAYMENT_LABELS, resolvePaymentMethod } from "@/components/PaymentMethodSelector";
import PaymentProofField from "@/components/PaymentProofField";
import OrderSuccessModal from "@/components/checkout/OrderSuccessModal";
import { submitDirectOrder } from "@/lib/directOrder";
import RelatedServices from "@/components/RelatedServices";
import { useHistory } from "@/contexts/HistoryContext";
import { useToast } from "@/components/Toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { useCart } from "@/contexts/CartContext";
import FAQ from "@/components/FAQ";
import StepGuide from "@/components/StepGuide";
import { Field } from "@/components/FormField";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import { useAccountContact } from "@/lib/useAccountContact";
import { makeId } from "@/lib/uid";

// FAQ en français pour le JSON-LD SEO
const FAQ_FR = [
  { q: "Comment payer sa facture Eneo sans se déplacer à Douala ?", a: "Envoyez le montant + 200 FCFA de commission via MTN MoMo ou Orange Money, puis transmettez votre numéro de compteur sur WhatsApp. Nous réglons votre facture Eneo sous 15 minutes et vous envoyons la confirmation de paiement." },
  { q: "Peut-on payer Canal+ avec MTN MoMo via Chreol Empire ?", a: "Oui, nous prenons en charge Canal+, Eneo, Camwater et StarTimes. Commission unique de 200 FCFA par facture, quel que soit le montant. Paiement accepté par MTN MoMo, Orange Money ou Express Union." },
  { q: "Quel est le coût du service de paiement de factures ?", a: "200 FCFA fixe par facture, quel que soit le montant. Pas de pourcentage, pas de frais cachés. Pour 5 000 FCFA de facture, vous payez 5 200 FCFA au total. Service disponible 7j/7 de 7h à 23h." },
  { q: "Comment transférer de l'Orange Money vers MTN MoMo au Cameroun ?", a: "Via notre service d'échange MoMo : indiquez votre numéro Orange Money source et votre numéro MTN MoMo destination. Taux 1:1 avec une commission de 1 %. Minimum 1 000 FCFA, maximum 500 000 FCFA." },
];

const PAGE_FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_FR.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

type Tab = "factures" | "momo";
type IdType = "phone" | "contract" | "decoder" | "invoice";

const MOMO_EXCHANGE_COMMISSION_RATE = 0.01;

const ID_TYPE_OPTIONS: {
  id: IdType;
  shortLabel: string;
  fieldLabel: string;
  detailLabel: string;
  placeholder: string;
  inputType: "tel" | "text";
  maxLength: number;
}[] = [
  {
    id: "phone",
    shortLabel: "Téléphone abonné",
    fieldLabel: "Numéro de téléphone de l'abonné",
    detailLabel: "téléphone abonné",
    placeholder: "6XXXXXXXX",
    inputType: "tel",
    maxLength: 9,
  },
  {
    id: "contract",
    shortLabel: "N° de contrat",
    fieldLabel: "Numéro de contrat",
    detailLabel: "numéro de contrat",
    placeholder: "ex: CTR-2026-0045",
    inputType: "text",
    maxLength: 32,
  },
  {
    id: "decoder",
    shortLabel: "N° du décodeur",
    fieldLabel: "Numéro du décodeur",
    detailLabel: "numéro de décodeur",
    placeholder: "12345678901234",
    inputType: "tel",
    maxLength: 14,
  },
  {
    id: "invoice",
    shortLabel: "N° de facture",
    fieldLabel: "Numéro de facture",
    detailLabel: "numéro de facture",
    placeholder: "ex: FAC-2026-00123",
    inputType: "text",
    maxLength: 32,
  },
];

export default function FacturesPage() {
  useEffect(() => { track("service_view", { service: "factures" }); }, []);
  const {
    authenticated,
    sessionUserId,
    accountName,
    accountEmail,
    accountPhone,
    accountLocalPhone,
    profileSaving,
    persistContact,
  } = useAccountContact();
  const { addEntry } = useHistory();
  const { showToast } = useToast();
  const { t } = useLanguage();
  const { addItem } = useCart();

  const STEPS_FACTURES = [
    { icon: "📋", title: t("fa.step1.t"), description: t("fa.step1.d") },
    { icon: "🔢", title: t("fa.step2.t"), description: t("fa.step2.d"), tip: t("fa.step2.tip") },
    { icon: "📧", title: t("fa.step3.t"), description: t("fa.step3.d") },
    { icon: "💬", title: t("fa.step4.t"), description: t("fa.step4.d") },
    { icon: "✅", title: t("fa.step5.t"), description: t("fa.step5.d"), tip: t("fa.step5.tip") },
  ];
  const PAGE_FAQ = [
    { q: t("fa.faq1.q"), a: t("fa.faq1.a") },
    { q: t("fa.faq2.q"), a: t("fa.faq2.a") },
    { q: t("fa.faq3.q"), a: t("fa.faq3.a") },
    { q: t("fa.faq4.q"), a: t("fa.faq4.a") },
  ];

  const orderIdRef = useRef("");
  const [tab, setTab]       = useState<Tab>("factures");
  const [cartDialog, setCartDialog] = useState(false);
  const [payOp, setPayOp]   = useState<string | null>(null);
  const [payLine, setPayLine] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);

  /* --- Shared --- */
  const [emailInput, setEmailInput]     = useState<string | null>(null);

  /* --- Factures form --- */
  const [biller, setBiller]   = useState<string | null>(null);
  const [idType, setIdType]   = useState<IdType>("phone");
  const [identifier, setIdentifier] = useState("");
  const [contactPhoneInput, setContactPhoneInput] = useState<string | null>(null);
  const [amount, setAmount]   = useState("");
  const [facErrors, setFacErrors] = useState<Record<string, string>>({});

  /* --- MoMo exchange form --- */
  const [srcOp, setSrcOp]     = useState("orange");
  const [srcPhoneInput, setSrcPhoneInput] = useState<string | null>(null);
  const [dstOp, setDstOp]     = useState("mtn");
  const [dstPhone, setDstPhone] = useState("");
  const [momoAmt, setMomoAmt] = useState("");
  const [momoErrors, setMomoErrors] = useState<Record<string, string>>({});

  const defaultLocal9 = accountLocalPhone.slice(0, 9);
  const email = emailInput ?? accountEmail;
  const contactPhone = contactPhoneInput ?? defaultLocal9;
  const srcPhone = srcPhoneInput ?? defaultLocal9;
  const activeFactureLocalPhone = tab === "factures"
    ? (idType === "phone" ? (identifier.trim() ? identifier : defaultLocal9) : contactPhone)
    : srcPhone;
  const currentComposedPhone = activeFactureLocalPhone.trim() ? `+237${activeFactureLocalPhone.replace(/\D/g, "").slice(0, 9)}` : "";
  const setEmail = (val: string) => setEmailInput(val);
  const setContactPhone = (val: string) => setContactPhoneInput(val);
  const setSrcPhone = (val: string) => setSrcPhoneInput(val);
  const activeIdOption = ID_TYPE_OPTIONS.find(o => o.id === idType) ?? ID_TYPE_OPTIONS[0];

  /* === Factures logic === */
  const numFacAmt = parseInt(amount) || 0;
  const totalFacture = numFacAmt + FACTURE_COMMISSION;

  function validateFacture(requirePayOp = false) {
    const e: Record<string, string> = {};
    if (!biller) e.biller = t("fa.choose_biller");
    const cleanId = identifier.trim();
    const idDigits = cleanId.replace(/\D/g, "");
    if (idType === "phone" && idDigits.replace(/^237/, "").length < 9) e.identifier = t("fa.id_phone_err");
    if (idType === "decoder" && idDigits.length < 14) e.identifier = t("fa.id_decoder_err");
    if (idType === "contract" && cleanId.length < 4) e.identifier = "Numéro de contrat requis (min. 4 caractères).";
    if (idType === "invoice" && cleanId.length < 4) e.identifier = "Numéro de facture requis (min. 4 caractères).";
    if (idType !== "phone") {
      const contact = contactPhone.replace(/\D/g, "").replace(/^237/, "");
      if (contact.length < 9) e.contactPhone = "Téléphone de contact requis (9 chiffres).";
    }
    if (!amount || numFacAmt < 500) e.amount = t("fa.amount_min500");
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = t("err.email_valid");
    if (requirePayOp && (!payOp || !PAYMENT_LABELS[payOp])) e.payOp = "Opérateur de paiement requis";
    setFacErrors(e);
    return Object.keys(e).length === 0;
  }

  function buildFactureMsgPlain() {
    const billerName = FACTURE_BILLERS.find(b => b.id === biller)?.name ?? biller;
    const ref = orderIdRef.current ? ` — Réf #${orderIdRef.current.slice(-8).toUpperCase()}` : "";
    const pay = payOp ? `\nPaiement : ${resolvePaymentMethod(payOp)}${payLine ? `\n${payLine}` : ""}` : "";
    return `📋 PAIEMENT FACTURE${ref}\nFournisseur : ${billerName}\nIdentifiant (${activeIdOption.detailLabel}) : ${identifier.trim()}\nMontant facture : ${numFacAmt.toLocaleString("fr-FR")} FCFA\nCommission : ${FACTURE_COMMISSION} FCFA\nTotal à payer : ${totalFacture.toLocaleString("fr-FR")} FCFA${pay}`;
  }

  function handleFactureBeforeOpen() {
    const ok = validateFacture(true);
    if (!ok) { showToast(t("err.fix"), "error"); return false; }
    const billerName = FACTURE_BILLERS.find(b => b.id === biller)?.name ?? "";
    addEntry({
      service: `Facture — ${billerName}`,
      details: `${numFacAmt.toLocaleString("fr-FR")} FCFA + ${FACTURE_COMMISSION} FCFA commission`,
      amount: totalFacture,
      currency: "FCFA",
      status: "pending",
    });
    if (!orderIdRef.current) orderIdRef.current = makeId(`facture-${biller}`);
    void notifyFacture();
    return true;
  }

  async function notifyFacture() {
    const billerName = FACTURE_BILLERS.find(b => b.id === biller)?.name ?? "";
    const id = orderIdRef.current || makeId(`facture-${biller}`);
    orderIdRef.current = id;
    setSubmittedOrderId(id);
    const selectedOpId = payOp ?? "";
    const methodLabel = PAYMENT_LABELS[selectedOpId] ?? "Via WhatsApp";
    const paysByMomo = selectedOpId === "mtn" || selectedOpId === "orange";
    const opFee = collectionFee(totalFacture, selectedOpId);
    const resolvedName = accountName || email.split("@")[0];
    const usedPhone = (idType === "phone" ? identifier : contactPhone).replace(/\D/g, "");
    void persistContact({
      name: resolvedName,
      email,
      phone: usedPhone ? `+237${usedPhone.slice(-9)}` : undefined,
      syncProfile,
    });
    const res = await submitDirectOrder({
      orderId: id,
      proofFile,
      payload: {
        userId: sessionUserId,
        clientName: resolvedName,
        clientEmail: email,
        clientPhone: usedPhone,
        paymentMethod: methodLabel,
        collectionOperator: paysByMomo ? selectedOpId : undefined,
        items: [{
          name: `Facture ${billerName}`,
          qty: 1,
          price: numFacAmt,
          amount: `${numFacAmt.toLocaleString("fr-FR")} FCFA`,
          details: `Identifiant (${activeIdOption.detailLabel}) : ${identifier.trim()}`,
        }],
        total: totalFacture + opFee,
        serviceTotal: totalFacture,
        operatorFee: opFee > 0 ? opFee : undefined,
        operatorFeeLabel: opFee > 0 ? collectionFeeLabel(selectedOpId) : undefined,
        commission: FACTURE_COMMISSION,
        commissionLabel: "Commission service",
        sourceUrl: window.location.href,
      },
    });
    if (!res.ok && res.error) {
      showToast(res.error, "error");
    }
  }

  /* === MoMo exchange logic === */
  const numMomoAmt = parseInt(momoAmt) || 0;
  const momoCommission = Math.round(numMomoAmt * MOMO_EXCHANGE_COMMISSION_RATE);
  const momoTotal = numMomoAmt + momoCommission;

  function validateMomo() {
    const e: Record<string, string> = {};
    if (srcOp === dstOp) e.dstOp = t("fa.momo_diff_op");
    const spD = srcPhone.replace(/\D/g, "").replace(/^237/, "");
    const dpD = dstPhone.replace(/\D/g, "").replace(/^237/, "");
    if (spD.length < 9) e.srcPhone = t("fa.momo_src_err");
    if (dpD.length < 9) e.dstPhone = t("fa.momo_dst_err");
    if (!momoAmt || numMomoAmt < 1000 || numMomoAmt > 500000) e.momoAmt = t("fa.momo_min");
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = t("err.email_valid");
    setMomoErrors(e);
    return Object.keys(e).length === 0;
  }

  function buildMomoMsgPlain() {
    const src = MOMO_OPERATORS.find(o => o.id === srcOp)?.name ?? srcOp;
    const dst = MOMO_OPERATORS.find(o => o.id === dstOp)?.name ?? dstOp;
    const ref = orderIdRef.current ? ` — Réf #${orderIdRef.current.slice(-8).toUpperCase()}` : "";
    return `🔄 ÉCHANGE MOBILE MONEY${ref}\nDe : ${src} — +237 ${srcPhone}\nVers : ${dst} — +237 ${dstPhone}\nMontant à échanger : ${numMomoAmt.toLocaleString("fr-FR")} FCFA\nCommission (1 %) : ${momoCommission.toLocaleString("fr-FR")} FCFA\nTotal à payer : ${momoTotal.toLocaleString("fr-FR")} FCFA\nÀ recevoir : ${numMomoAmt.toLocaleString("fr-FR")} FCFA`;
  }

  function handleMomoBeforeOpen() {
    const ok = validateMomo();
    if (!ok) { showToast(t("err.fix"), "error"); return false; }
    const srcName = MOMO_OPERATORS.find(o => o.id === srcOp)?.name ?? srcOp;
    const dstName = MOMO_OPERATORS.find(o => o.id === dstOp)?.name ?? dstOp;
    addEntry({
      service: "Échange MoMo",
      details: `${srcName} → ${dstName} (commission 1 %)`,
      amount: momoTotal,
      currency: "FCFA",
      status: "pending",
    });
    if (!orderIdRef.current) orderIdRef.current = makeId(`momo-${srcOp}-${dstOp}`);
    void notifyMomo();
    return true;
  }

  async function notifyMomo() {
    const srcName = MOMO_OPERATORS.find(o => o.id === srcOp)?.name ?? srcOp;
    const dstName = MOMO_OPERATORS.find(o => o.id === dstOp)?.name ?? dstOp;
    const id = orderIdRef.current || makeId(`momo-${srcOp}-${dstOp}`);
    orderIdRef.current = id;
    setSubmittedOrderId(id);
    const paysByMomo = srcOp === "mtn" || srcOp === "orange";
    const resolvedName = accountName || email.split("@")[0];
    void persistContact({
      name: resolvedName,
      email,
      phone: srcPhone ? `+237${srcPhone.replace(/\D/g, "").slice(-9)}` : undefined,
      syncProfile,
    });
    const res = await submitDirectOrder({
      orderId: id,
      proofFile,
      payload: {
        userId: sessionUserId,
        clientName: resolvedName,
        clientEmail: email,
        clientPhone: srcPhone,
        paymentMethod: srcName,
        collectionOperator: paysByMomo ? srcOp : undefined,
        items: [{
          name: `Échange MoMo ${srcName} → ${dstName}`,
          qty: 1,
          price: numMomoAmt,
          amount: `${numMomoAmt.toLocaleString("fr-FR")} FCFA`,
          details: `De : +237 ${srcPhone} (${srcName})\nVers : +237 ${dstPhone} (${dstName})`,
        }],
        total: momoTotal,
        serviceTotal: momoTotal,
        commission: momoCommission,
        commissionLabel: "Commission échange (1 %)",
        sourceUrl: window.location.href,
      },
    });
    if (!res.ok && res.error) {
      showToast(res.error, "error");
    }
  }

  const inputCls  = "w-full px-4 py-3 rounded-2xl text-white text-sm outline-none";
  const inputBase = { background: "var(--bg-elevated)", border: "1px solid var(--border)" };
  const inputErr  = { ...inputBase, borderColor: "#EF4444" };

  return (
    <div className="max-w-2xl lg:max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: "var(--text-muted)" }}>
        <a href="/services" className="hover:text-white transition-colors">{t("nav.services")}</a>
        <span>›</span>
        <span style={{ color: "var(--gold)" }}>{t("fa.breadcrumb")}</span>
      </div>

      {/* Redesigned Header */}
      <div
        className="rounded-3xl p-5 sm:p-6 mb-7"
        style={{
          background: "linear-gradient(155deg, rgba(201,168,76,0.12) 0%, rgba(18,18,18,0.95) 60%)",
          boxShadow: "0 0 0 1px rgba(201,168,76,0.22), 0 18px 40px rgba(0,0,0,0.45)",
        }}
      >
        <h1 className="text-balance text-2xl sm:text-3xl font-black text-white mb-2">{t("p.factures.title")}</h1>
        <p className="text-pretty text-sm mb-4" style={{ color: "var(--text-secondary)" }}>
          {t("p.factures.sub")}
        </p>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 tabular-nums"
            style={{ background: "rgba(255,107,0,0.14)", color: "#FF9F59", boxShadow: "0 0 0 1px rgba(255,107,0,0.28)" }}
          >
            <Receipt size={13} /> Factures : {FACTURE_COMMISSION} FCFA fixe
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 tabular-nums"
            style={{ background: "rgba(201,168,76,0.14)", color: "var(--gold)", boxShadow: "0 0 0 1px rgba(201,168,76,0.28)" }}
          >
            <ArrowLeftRight size={13} /> Échange MoMo : 1 % commission
          </span>
        </div>
      </div>

      {/* Tab toggle */}
      <div
        className="grid grid-cols-2 gap-1.5 rounded-2xl p-1.5 mb-7"
        style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
      >
        {([
          ["factures", t("fa.tab_bills"), Receipt],
          ["momo", t("fa.tab_momo"), ArrowLeftRight],
        ] as const).map(([tk, label, Icon]) => {
          const active = tab === tk;
          return (
            <button
              key={tk}
              type="button"
              onClick={() => setTab(tk)}
              className="min-h-11 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
              style={{
                background: active ? "var(--gold)" : "transparent",
                color: active ? "#0A0A0A" : "var(--text-secondary)",
              }}
            >
              <Icon size={15} className="shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {tab === "factures" ? (
          <motion.div key="factures" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="flex flex-col gap-5">

            {/* 1. Biller selection */}
            <section
              className="rounded-3xl p-4 sm:p-5"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                1. {t("fa.choose_biller")}
              </p>
              <p className="text-xs mb-3" style={{ color: "var(--text-secondary)" }}>
                Sélectionnez le service à régler (électricité, eau ou abonnement TV).
              </p>
              {facErrors.biller && <p className="text-xs font-semibold mb-2" style={{ color: "#EF4444" }}>{facErrors.biller}</p>}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {FACTURE_BILLERS.map(b => {
                  const selected = biller === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => { setBiller(b.id); setFacErrors(p => ({ ...p, biller: "" })); }}
                      className="flex flex-col items-center gap-2 p-3 rounded-2xl transition-[background-color,box-shadow,transform] duration-150 ease-out hover:-translate-y-0.5 active:scale-[0.96]"
                      style={{
                        background: selected ? `${b.color}1F` : "var(--bg-elevated)",
                        boxShadow: selected ? `0 0 0 2px ${b.color}` : "0 0 0 1px rgba(255,255,255,0.08)",
                      }}
                    >
                      <div
                        className="relative w-12 h-12 rounded-xl overflow-hidden flex items-center justify-center outline outline-1 -outline-offset-1 outline-white/10"
                        style={{ background: `${b.color}18` }}
                      >
                        <Image src={b.image} alt={b.name} fill style={{ objectFit: "contain" }} unoptimized className="p-1" />
                      </div>
                      <p className="text-xs font-black text-white">{b.name}</p>
                      <p className="text-[10px] text-center leading-tight" style={{ color: "var(--text-muted)" }}>{b.desc}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Identifiant Collecte (4 options) */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-4"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  2. Identifiant Collecte
                </p>
                <p className="text-xs mb-3" style={{ color: "var(--text-secondary)" }}>
                  Renseignez la référence de votre facture : téléphone abonné, N° de contrat, décodeur ou N° de facture.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {ID_TYPE_OPTIONS.map((opt) => {
                    const active = idType === opt.id;
                    const Icon =
                      opt.id === "phone"
                        ? Phone
                        : opt.id === "contract"
                          ? FileText
                          : opt.id === "decoder"
                            ? Tv
                            : Hash;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => { setIdType(opt.id); setIdentifier(""); setFacErrors(p => ({ ...p, identifier: "" })); }}
                        className="min-h-11 flex items-center gap-2 py-2.5 px-3 rounded-xl text-left text-xs font-bold transition-[background-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.96]"
                        style={{
                          background: active ? "var(--gold)" : "var(--bg-elevated)",
                          color: active ? "#0A0A0A" : "var(--text-secondary)",
                          boxShadow: active ? "0 0 0 1px var(--gold)" : "0 0 0 1px rgba(255,255,255,0.08)",
                        }}
                      >
                        <Icon size={14} className="shrink-0" />
                        <span className="leading-tight">{opt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field label={activeIdOption.fieldLabel} error={facErrors.identifier}>
                <div className="flex items-center rounded-2xl overflow-hidden" style={facErrors.identifier ? inputErr : inputBase}>
                  {idType === "phone" && (
                    <span className="px-3 text-sm font-bold shrink-0" style={{ color: "var(--text-muted)" }}>+237</span>
                  )}
                  <input
                    type={activeIdOption.inputType}
                    placeholder={activeIdOption.placeholder}
                    value={identifier}
                    maxLength={activeIdOption.maxLength}
                    onChange={e => {
                      const val = idType === "phone" || idType === "decoder" ? e.target.value.replace(/\D/g, "") : e.target.value;
                      setIdentifier(val);
                      setFacErrors(p => ({ ...p, identifier: "" }));
                    }}
                    className="flex-1 px-4 py-3 bg-transparent text-white text-sm outline-none tabular-nums"
                    style={idType === "phone" ? { paddingLeft: 0 } : {}}
                  />
                </div>
              </Field>

              {idType !== "phone" && (
                <Field label="Téléphone de contact" error={facErrors.contactPhone}>
                  <div className="flex items-center rounded-2xl overflow-hidden" style={facErrors.contactPhone ? inputErr : inputBase}>
                    <span className="px-3 text-sm font-bold shrink-0" style={{ color: "var(--text-muted)" }}>+237</span>
                    <input
                      type="tel"
                      placeholder="6XXXXXXXX"
                      value={contactPhone}
                      maxLength={9}
                      onChange={e => { setContactPhone(e.target.value.replace(/\D/g, "")); setFacErrors(p => ({ ...p, contactPhone: "" })); }}
                      className="flex-1 px-4 py-3 bg-transparent text-white text-sm outline-none tabular-nums"
                      style={{ paddingLeft: 0 }}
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
                      void persistContact({ name: accountName, email, phone: currentComposedPhone, syncProfile: true }).then((ok) => {
                        if (ok) {
                          setProfileSavedToast(true);
                          setTimeout(() => setProfileSavedToast(false), 3000);
                        }
                      });
                    }}
                  />
                </Field>
              )}
            </section>

            {/* 3. Amount & Contact Email */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-4"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  3. Montant &amp; Contact
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Saisissez le montant exact de la facture (min. 500 FCFA) et votre email pour recevoir le reçu.
                </p>
              </div>

              <Field label={t("fa.bill_amount")} error={facErrors.amount}>
                <input
                  type="number"
                  min="500"
                  placeholder="ex: 10 000"
                  value={amount}
                  onChange={e => { setAmount(e.target.value); setFacErrors(p => ({ ...p, amount: "" })); }}
                  className={`${inputCls} tabular-nums`}
                  style={facErrors.amount ? inputErr : inputBase}
                />
              </Field>

              <Field label={t("f.email")} error={facErrors.email}>
                <input
                  type="email"
                  placeholder={t("f.email.ph")}
                  value={email}
                  onChange={e => { setEmail(e.target.value); setFacErrors(p => ({ ...p, email: "" })); }}
                  className={inputCls}
                  style={facErrors.email ? inputErr : inputBase}
                />
              </Field>

              {/* Summary */}
              {numFacAmt >= 500 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-2xl p-4"
                  style={{ background: "rgba(255,107,0,0.1)", boxShadow: "0 0 0 1px rgba(255,107,0,0.32)" }}
                >
                  <div className="flex justify-between text-sm mb-1.5">
                    <span style={{ color: "var(--text-secondary)" }}>{t("fa.bill_word")}</span>
                    <span className="text-white font-bold tabular-nums">{numFacAmt.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                  <div className="flex justify-between text-sm mb-2">
                    <span style={{ color: "var(--text-secondary)" }}>{t("fa.commission_fixed")}</span>
                    <span className="text-white font-bold tabular-nums">{FACTURE_COMMISSION} FCFA</span>
                  </div>
                  <div className="flex justify-between text-base pt-2" style={{ borderTop: "1px solid rgba(255,107,0,0.25)" }}>
                    <span className="font-black text-white">{t("cart.total")}</span>
                    <span className="font-black tabular-nums" style={{ color: "var(--gold)" }}>{totalFacture.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                </motion.div>
              )}
            </section>

            {/* 4. Payment */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-4"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  4. Paiement
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Réglez par Mobile Money ou autre moyen, joignez votre preuve puis validez la commande.
                </p>
              </div>
              <PaymentMethodSelector
                value={payOp}
                onChange={(opId) => { setPayOp(opId); setFacErrors(p => ({ ...p, payOp: "" })); }}
                amount={totalFacture}
                motif="Paiement facture"
                required
                error={facErrors.payOp}
                proofFile={proofFile}
                onProofFile={setProofFile}
                onInstructionLine={setPayLine}
              />

              <div className="flex gap-2 items-stretch">
                {/* Cart button → mini dialog */}
                <div className="relative flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!validateFacture()) { showToast(t("err.fix"), "error"); return; }
                      setCartDialog(true);
                    }}
                    className="w-full h-full min-h-12 py-3.5 rounded-full font-black text-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
                    style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)", boxShadow: "0 0 0 1px rgba(255,255,255,0.12)" }}
                  >
                    {t("fa.cart")}
                  </button>

                  {/* Mini confirmation dialog */}
                  {cartDialog && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setCartDialog(false)} />
                      <div className="absolute bottom-full mb-3 left-0 right-0 z-50 rounded-2xl p-4 flex flex-col gap-3"
                        style={{ background: "var(--bg-elevated)", boxShadow: "0 0 0 1px rgba(255,255,255,0.14), 0 8px 32px rgba(0,0,0,0.6)", minWidth: 220 }}>
                        <p className="text-xs font-black uppercase tracking-wider" style={{ color: "var(--gold)" }}>{t("fa.add_to_cart")}</p>
                        <div className="text-xs flex flex-col gap-1" style={{ color: "var(--text-secondary)" }}>
                          <p><span style={{ color: "var(--text-primary)" }} className="font-bold">{FACTURE_BILLERS.find(b => b.id === biller)?.name}</span></p>
                          <p>{activeIdOption.shortLabel} : {identifier}</p>
                          <p className="font-black tabular-nums" style={{ color: "var(--gold)" }}>{totalFacture.toLocaleString("fr-FR")} FCFA</p>
                        </div>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setCartDialog(false)}
                            className="flex-1 min-h-10 py-2 rounded-xl text-xs font-bold active:scale-[0.96]"
                            style={{ background: "var(--bg-card)", color: "var(--text-muted)" }}>
                            {t("fa.cancel")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const billerName = FACTURE_BILLERS.find(b => b.id === biller)?.name ?? "";
                              addItem({
                                id: `facture-${biller}-${identifier.trim()}`,
                                cardName: `Facture ${billerName}`,
                                amount: `${numFacAmt.toLocaleString("fr-FR")} FCFA`,
                                price: totalFacture,
                                details: `Identifiant (${activeIdOption.detailLabel}) : ${identifier.trim()}`,
                                type: "buy",
                              });
                              setCartDialog(false);
                              showToast(t("toast.added_cart"), "success");
                            }}
                            className="flex-1 min-h-10 py-2 rounded-xl text-xs font-black active:scale-[0.96]"
                            style={{ background: "var(--gold)", color: "#0A0A0A" }}>
                            {t("fa.confirm")}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <WAPopover
                  onBeforeOpen={handleFactureBeforeOpen}
                  onAfterSend={() => setShowModal(true)}
                  getMsg={buildFactureMsgPlain}
                  prefillPrenom={email.split("@")[0]}
                  className="flex-1 min-h-12 py-3.5 rounded-full font-black text-white text-sm flex items-center justify-center gap-2 transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
                  style={{ background: "#25D366" }}
                >
                  <Image src={IMAGES.whatsapp} alt="" width={18} height={18} unoptimized className="shrink-0" />
                  {t("fa.order")}
                </WAPopover>
              </div>
            </section>
          </motion.div>
        ) : (
          <motion.div key="momo" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="flex flex-col gap-5">

            {/* Info banner */}
            <div
              className="rounded-2xl p-4 text-xs font-semibold flex items-center justify-between gap-3"
              style={{ background: "#1A1500", boxShadow: "0 0 0 1px rgba(201,168,76,0.35)", color: "var(--gold)" }}
            >
              <span>🔄 Échange 1:1 — Commission : 1 % · Taux appliqué : 1 FCFA = 1 FCFA</span>
            </div>

            {/* 1. Source */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-3"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  1. {t("fa.src_op")}
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Choisissez le réseau qui envoie l&apos;argent et saisissez le numéro émetteur.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MOMO_OPERATORS.map(o => {
                  const selected = srcOp === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSrcOp(o.id)}
                      className="min-h-11 flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-2xl text-[11px] font-bold transition-[background-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.96]"
                      style={{
                        background: selected ? `${o.color}22` : "var(--bg-elevated)",
                        boxShadow: selected ? `0 0 0 2px ${o.color}` : "0 0 0 1px rgba(255,255,255,0.08)",
                        color: selected ? o.color : "var(--text-secondary)",
                      }}
                    >
                      {o.image ? (
                        <div className="relative w-8 h-8 rounded-lg overflow-hidden outline outline-1 -outline-offset-1 outline-white/10">
                          <Image src={o.image} alt={o.name} fill style={{ objectFit: "cover" }} unoptimized />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-xs" style={{ background: o.color }}>
                          {o.name.slice(0, 1)}
                        </div>
                      )}
                      <span className="leading-tight text-center">{o.name}</span>
                    </button>
                  );
                })}
              </div>
              <Field label={t("fa.src_num")} error={momoErrors.srcPhone}>
                <div className="flex items-center rounded-2xl overflow-hidden" style={momoErrors.srcPhone ? inputErr : inputBase}>
                  <span className="px-3 text-sm font-bold shrink-0" style={{ color: "var(--text-muted)" }}>+237</span>
                  <input
                    type="tel"
                    placeholder="6XXXXXXXX"
                    value={srcPhone}
                    maxLength={9}
                    onChange={e => { setSrcPhone(e.target.value.replace(/\D/g, "")); setMomoErrors(p => ({ ...p, srcPhone: "" })); }}
                    className="flex-1 py-3 pr-4 bg-transparent text-white text-sm outline-none tabular-nums"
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
                    void persistContact({ name: accountName, email, phone: currentComposedPhone, syncProfile: true }).then((ok) => {
                      if (ok) {
                        setProfileSavedToast(true);
                        setTimeout(() => setProfileSavedToast(false), 3000);
                      }
                    });
                  }}
                />
              </Field>
            </section>

            {/* Arrow divider */}
            <div className="flex justify-center -my-2">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-full"
                style={{ background: "var(--bg-elevated)", boxShadow: "0 0 0 1px rgba(201,168,76,0.35)", color: "var(--gold)" }}
              >
                <ArrowDown size={16} />
              </div>
            </div>

            {/* 2. Destination */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-3"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  2. {t("fa.dst_op")}
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Sélectionnez l&apos;opérateur de réception (différent de la source) et le numéro bénéficiaire.
                </p>
              </div>
              {momoErrors.dstOp && <p className="text-xs font-semibold" style={{ color: "#EF4444" }}>{momoErrors.dstOp}</p>}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MOMO_OPERATORS.map(o => {
                  const selected = dstOp === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => { setDstOp(o.id); setMomoErrors(p => ({ ...p, dstOp: "" })); }}
                      className="min-h-11 flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-2xl text-[11px] font-bold transition-[background-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.96]"
                      style={{
                        background: selected ? `${o.color}22` : "var(--bg-elevated)",
                        boxShadow: selected ? `0 0 0 2px ${o.color}` : "0 0 0 1px rgba(255,255,255,0.08)",
                        color: selected ? o.color : "var(--text-secondary)",
                      }}
                    >
                      {o.image ? (
                        <div className="relative w-8 h-8 rounded-lg overflow-hidden outline outline-1 -outline-offset-1 outline-white/10">
                          <Image src={o.image} alt={o.name} fill style={{ objectFit: "cover" }} unoptimized />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-xs" style={{ background: o.color }}>
                          {o.name.slice(0, 1)}
                        </div>
                      )}
                      <span className="leading-tight text-center">{o.name}</span>
                    </button>
                  );
                })}
              </div>
              <Field label={t("fa.dst_num")} error={momoErrors.dstPhone}>
                <div className="flex items-center rounded-2xl overflow-hidden" style={momoErrors.dstPhone ? inputErr : inputBase}>
                  <span className="px-3 text-sm font-bold shrink-0" style={{ color: "var(--text-muted)" }}>+237</span>
                  <input
                    type="tel"
                    placeholder="6XXXXXXXX"
                    value={dstPhone}
                    maxLength={9}
                    onChange={e => { setDstPhone(e.target.value.replace(/\D/g, "")); setMomoErrors(p => ({ ...p, dstPhone: "" })); }}
                    className="flex-1 py-3 pr-4 bg-transparent text-white text-sm outline-none tabular-nums"
                  />
                </div>
              </Field>
            </section>

            {/* 3. Amount, Commission 1% & Confirmation */}
            <section
              className="rounded-3xl p-4 sm:p-5 flex flex-col gap-4"
              style={{ background: "var(--bg-card)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}
            >
              <div>
                <p className="text-xs font-black uppercase tracking-wider mb-1" style={{ color: "var(--gold)" }}>
                  3. Montant &amp; Validation
                </p>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Entrez le montant à recevoir (1 000 – 500 000 FCFA) : la commission de 1 % s&apos;ajoute au total à payer.
                </p>
              </div>

              <Field label={t("fa.momo_amount_lbl")} error={momoErrors.momoAmt}>
                <input
                  type="number"
                  min="1000"
                  max="500000"
                  placeholder="ex: 20 000"
                  value={momoAmt}
                  onChange={e => { setMomoAmt(e.target.value); setMomoErrors(p => ({ ...p, momoAmt: "" })); }}
                  className={`${inputCls} tabular-nums`}
                  style={momoErrors.momoAmt ? inputErr : inputBase}
                />
              </Field>

              <Field label={t("f.email")} error={momoErrors.email}>
                <input
                  type="email"
                  placeholder={t("f.email.ph")}
                  value={email}
                  onChange={e => { setEmail(e.target.value); setMomoErrors(p => ({ ...p, email: "" })); }}
                  className={inputCls}
                  style={momoErrors.email ? inputErr : inputBase}
                />
              </Field>

              {/* Result with 1% commission */}
              {numMomoAmt >= 1000 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-2xl p-4 flex flex-col gap-2"
                  style={{ background: "rgba(201,168,76,0.1)", boxShadow: "0 0 0 1px rgba(201,168,76,0.34)" }}
                >
                  <div className="flex items-center justify-between text-sm">
                    <span style={{ color: "var(--text-secondary)" }}>Montant à recevoir</span>
                    <span className="font-bold text-white tabular-nums">{numMomoAmt.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span style={{ color: "var(--text-secondary)" }}>Commission (1 %)</span>
                    <span className="font-bold text-white tabular-nums">{momoCommission.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                  <div
                    className="pt-2 mt-1 flex items-center justify-between"
                    style={{ borderTop: "1px solid rgba(201,168,76,0.28)" }}
                  >
                    <span className="text-sm font-black uppercase tracking-wider text-white">Total à payer</span>
                    <span className="text-xl font-black tabular-nums" style={{ color: "var(--gold)" }}>
                      {momoTotal.toLocaleString("fr-FR")} FCFA
                    </span>
                  </div>
                </motion.div>
              )}

              <div className="rounded-2xl p-3.5" style={{ background: "var(--bg-elevated)", boxShadow: "0 0 0 1px rgba(255,255,255,0.08)" }}>
                <PaymentProofField
                  fileName={proofFile?.name ?? ""}
                  error=""
                  onFile={setProofFile}
                />
              </div>

              <WAPopover
                onBeforeOpen={handleMomoBeforeOpen}
                onAfterSend={() => setShowModal(true)}
                getMsg={buildMomoMsgPlain}
                prefillPrenom={email.split("@")[0]}
                className="w-full min-h-12 py-3.5 rounded-full font-black text-white text-sm flex items-center justify-center gap-2 transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
                style={{ background: "#25D366" }}
              >
                <Image src={IMAGES.whatsapp} alt="" width={20} height={20} unoptimized className="shrink-0" />
                {t("fa.exchange_wa")}
              </WAPopover>
            </section>
          </motion.div>
        )}
      </AnimatePresence>
      <StepGuide title={t("fa.guide_title")} steps={STEPS_FACTURES} />
      <FAQ items={PAGE_FAQ} />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(PAGE_FAQ_SCHEMA) }} />
      <RelatedServices current="factures" />
      <OrderSuccessModal
        open={showModal}
        orderId={submittedOrderId}
        onClose={() => setShowModal(false)}
      />
    </div>
  );
}
