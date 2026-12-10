"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { track } from "@vercel/analytics";
import { motion, AnimatePresence } from "framer-motion";
import { CRYPTO_RATES, CRYPTO_NETWORKS, CRYPTO_WALLETS, MOMO_OPERATORS, IMAGES, fcfaToPaypalEur, collectionFee, collectionFeeLabel } from "@/lib/services";
import WAPopover from "@/components/WAPopover";
import PaymentMethodSelector, { PAYMENT_LABELS, resolvePaymentMethod } from "@/components/PaymentMethodSelector";
import PaymentProofField from "@/components/PaymentProofField";
import OrderSuccessModal from "@/components/checkout/OrderSuccessModal";
import { submitDirectOrder } from "@/lib/directOrder";
import RelatedServices from "@/components/RelatedServices";
import { useCart } from "@/contexts/CartContext";
import { useHistory } from "@/contexts/HistoryContext";
import { useToast } from "@/components/Toast";
import { useLanguage } from "@/contexts/LanguageContext";
import FAQ from "@/components/FAQ";
import StepGuide from "@/components/StepGuide";
import { Field, CalcRow } from "@/components/FormField";
import PayInstruction from "@/components/PayInstruction";
import { makeId } from "@/lib/uid";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import { useAccountContact } from "@/lib/useAccountContact";

// FAQ en français pour le JSON-LD SEO (marché camerounais francophone-dominant)
const FAQ_FR = [
  { q: "Quel est le taux USDT en FCFA aujourd'hui au Cameroun ?", a: "Le taux USDT/FCFA est mis à jour en temps réel dans notre ticker en haut de page. Nous achetons à 580 FCFA/$ et vendons à 700 FCFA/$. Ce taux est garanti au moment de votre transaction, sans aucune commission cachée." },
  { q: "Comment vendre ses crypto en FCFA au Cameroun sans arnaque ?", a: "Chreol Empire opère depuis 2012 à Douala. Processus sécurisé en 3 étapes : (1) envoyez vos crypto à notre adresse vérifiée, (2) partagez le TxID sur WhatsApp avec capture de l'envoi, (3) recevez votre FCFA sur MTN MoMo ou Orange Money sous 30 min post-confirmation blockchain." },
  { q: "Quelle blockchain utiliser pour envoyer de l'USDT au Cameroun ?", a: "TRC20 (réseau Tron) est recommandé : frais proches de zéro et confirmations en 1-2 minutes. BEP20 (BNB Chain) est aussi accepté. Évitez ERC20 pour l'USDT — les frais de gas Ethereum peuvent dépasser 10$." },
  { q: "Combien de temps pour recevoir son MoMo après vente crypto ?", a: "En général 15 à 30 minutes après la première confirmation blockchain. Pour BTC, jusqu'à 1 heure selon la congestion du réseau. Partagez votre TxID dès l'envoi pour que nous surveillions l'arrivée en temps réel." },
];

const PAGE_FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_FR.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default function CryptoPage() {
  useEffect(() => { track("service_view", { service: "crypto" }); }, []);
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
  const { addItem } = useCart();
  const { addEntry } = useHistory();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const orderIdRef = useRef("");
  const [direction, setDirection] = useState<"sell" | "buy">("sell");
  const [cryptoId, setCryptoId]   = useState("usdt");
  const [network, setNetwork]     = useState(CRYPTO_NETWORKS["usdt"][0]);
  const [amount, setAmount]       = useState("");
  const [txid, setTxid]           = useState("");
  const [beneficiaryInput, setBeneficiaryInput] = useState<string | null>(null);
  const [momoOp, setMomoOp]       = useState("orange");
  const [momoPhoneInput, setMomoPhoneInput] = useState<string | null>(null);
  const [receiveMode, setReceiveMode] = useState<"momo" | "paypal">("momo");
  const [paypalPayout, setPaypalPayout] = useState("");
  const [walletAddr, setWalletAddr] = useState("");
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [fiat, setFiat]             = useState<"XAF" | "USD">("XAF");
  const [errors, setErrors]       = useState<Record<string, string>>({});
  const [howOpen, setHowOpen]     = useState(false);
  const [payOp, setPayOp]         = useState<string | null>(null);
  const [payLine, setPayLine]     = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);

  const beneficiary = beneficiaryInput ?? accountName;
  const momoPhone = momoPhoneInput ?? accountLocalPhone;
  const email = emailInput ?? accountEmail;
  const currentComposedPhone = momoPhone.trim() ? `+237${momoPhone.replace(/\D/g, "")}` : "";
  const setBeneficiary = (val: string) => setBeneficiaryInput(val);
  const setMomoPhone = (val: string) => setMomoPhoneInput(val);
  const setEmail = (val: string) => setEmailInput(val);

  const STEPS_CRYPTO = [
    { icon: "₿",  title: t("c.step1.t"), description: t("c.step1.d"), tip: t("c.step1.tip") },
    { icon: "📧", title: t("c.step2.t"), description: t("c.step2.d") },
    { icon: "📬", title: t("c.step3.t"), description: t("c.step3.d"), tip: t("c.step3.tip") },
    { icon: "📤", title: t("c.step4.t"), description: t("c.step4.d"), tip: t("c.step4.tip") },
    { icon: "💰", title: t("c.step5.t"), description: t("c.step5.d"), tip: t("c.step5.tip") },
  ];
  const PAGE_FAQ = [
    { q: t("c.faq1.q"), a: t("c.faq1.a") },
    { q: t("c.faq2.q"), a: t("c.faq2.a") },
    { q: t("c.faq3.q"), a: t("c.faq3.a") },
    { q: t("c.faq4.q"), a: t("c.faq4.a") },
  ];

  const crypto   = CRYPTO_RATES.find(c => c.id === cryptoId)!;
  const networks = CRYPTO_NETWORKS[cryptoId] ?? [];
  const numAmount = parseFloat(amount) || 0;
  const usdt = CRYPTO_RATES.find(c => c.id === "usdt");
  const fcfaPerUsd = direction === "sell" ? (usdt?.buyRate ?? 580) : (usdt?.sellRate ?? 700);
  const typedFcfa = fiat === "USD" ? numAmount * fcfaPerUsd : numAmount;
  const cryptoQty = crypto.buyRate > 0 ? typedFcfa / crypto.buyRate : 0;

  const fcfaReceived   = direction === "sell" ? Math.round(typedFcfa) : 0;
  const cryptoReceived = direction === "buy" && crypto.sellRate > 0 ? typedFcfa / crypto.sellRate : 0;
  const buyBaseFcfa    = direction === "buy" ? Math.round(typedFcfa) : 0;
  const buyOperatorFee = direction === "buy" && payOp ? collectionFee(buyBaseFcfa, payOp) : 0;
  const buyOperatorFeeLabel = direction === "buy" && payOp ? collectionFeeLabel(payOp) : "";
  const buyTotalFcfa   = buyBaseFcfa + buyOperatorFee;

  function selectCrypto(id: string) {
    setCryptoId(id);
    setNetwork(CRYPTO_NETWORKS[id][0]);
    setAmount("");
    setErrors({});
  }

  function collectErrors(requirePayOp = false) {
    const errors: Record<string, string> = {};
    if (!amount || numAmount <= 0) errors.amount = t("err.amount_required");
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = t("err.email_valid");
    if (direction === "sell") {
      if (txid && txid.length < 20) errors.txid = t("c.txid_invalid");
      if (!beneficiary.trim()) errors.beneficiary = t("err.name_required");
      if (receiveMode === "paypal") {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(paypalPayout.trim())) errors.paypalPayout = "Email PayPal requis";
        const mpD = momoPhone.replace(/\D/g, "").replace(/^237/, "");
        if (mpD.length < 9) errors.momoPhone = t("err.phone_invalid");
      } else {
        const mpD = momoPhone.replace(/\D/g, "").replace(/^237/, "");
        if (mpD.length < 9) errors.momoPhone = t("err.phone_invalid");
      }
    } else {
      if (!walletAddr.trim()) errors.walletAddr = t("err.wallet_required");
      if (!momoPhone.trim()) errors.momoPhone = t("err.phone_invalid");
      if (requirePayOp && (!payOp || !PAYMENT_LABELS[payOp])) errors.payOp = "Opérateur de paiement requis";
    }
    return errors;
  }

  function applyErrors(requirePayOp = false) {
    const errors = collectErrors(requirePayOp);
    setErrors(errors);
    return errors;
  }

  function buildDetails() {
    const op          = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const depositAddr = CRYPTO_WALLETS[cryptoId]?.[network] ?? "—";
    if (direction === "sell") {
      return [
        `Crypto : ${crypto.name} | Réseau : ${network} | Saisi : ${numAmount.toLocaleString("fr-FR")} ${fiat === "USD" ? "USD" : "FCFA"} | Envoi : ${cryptoQty.toFixed(6)} ${crypto.unit}`,
        `Wallet Chreol Empire (${network}) : ${depositAddr}`,
        txid ? `TxID : ${txid}` : `TxID : en attente`,
        `Bénéficiaire : ${beneficiary} | ${receiveMode === "paypal" ? `PayPal ${paypalPayout}` : `${op} +237 ${momoPhone}`}`,
        `Email : ${email}`,
      ].join("\n");
    }
    const feeSegment = buyOperatorFee > 0 ? ` | Commission (${buyOperatorFeeLabel}) : ${buyOperatorFee.toLocaleString("fr-FR")} FCFA` : "";
    return `Crypto : ${crypto.name} | Réseau : ${network} | Montant de base : ${buyBaseFcfa.toLocaleString("fr-FR")} FCFA (${numAmount.toLocaleString("fr-FR")} ${fiat === "USD" ? "USD" : "FCFA"})${feeSegment} | Total à payer : ${buyTotalFcfa.toLocaleString("fr-FR")} FCFA\nWallet : ${walletAddr}\nEmail : ${email}`;
  }

  function buildMsgPlain() {
    const op          = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const depositAddr = CRYPTO_WALLETS[cryptoId]?.[network] ?? "—";
    const ref = orderIdRef.current ? `Réf #${orderIdRef.current.slice(-8).toUpperCase()}` : "";
    if (direction === "sell") {
      return [
        `📤 VENTE CRYPTO${ref ? ` — ${ref}` : ""}`,
        `Crypto : ${crypto.name} (${crypto.fullName})`,
        `Réseau : ${network}`,
        `Montant saisi : ${numAmount.toLocaleString("fr-FR")} ${fiat === "USD" ? "USD" : "FCFA"}`,
        `Crypto à envoyer : ${cryptoQty.toFixed(6)} ${crypto.unit}`,
        `À recevoir : ${fcfaReceived.toLocaleString("fr-FR")} FCFA`,
        ``,
        `📬 Envoyez à ce wallet (${network}) :`,
        depositAddr,
        txid ? `\n🔗 TxID : ${txid}` : `\n⏳ TxID : à fournir après envoi`,
        ``,
        receiveMode === "paypal"
          ? `💰 Réception PayPal « Proches et Familles »\nEmail : ${paypalPayout}\nMontant : ${fcfaToPaypalEur(fcfaReceived, "out").toFixed(2)} €`
          : `💰 Réception MoMo\nOpérateur : ${op}\nNuméro : +237 ${momoPhone}`,
        `Nom : ${beneficiary}`,
        `Email : ${email}`,
      ].join("\n");
    }
    const payPart = payOp ? `\nPaiement : ${resolvePaymentMethod(payOp)}${payLine ? `\n${payLine}` : ""}` : "";
    const feeLine = buyOperatorFee > 0 ? `\nCommission (${buyOperatorFeeLabel}) : ${buyOperatorFee.toLocaleString("fr-FR")} FCFA` : "";
    return `📥 ACHAT CRYPTO${ref ? ` — ${ref}` : ""}\nCrypto : ${crypto.name} (${crypto.fullName})\nRéseau : ${network}\nSaisi : ${numAmount.toLocaleString("fr-FR")} ${fiat === "USD" ? "USD" : "FCFA"}\nMontant de base : ${buyBaseFcfa.toLocaleString("fr-FR")} FCFA${feeLine}\nTotal à payer : ${buyTotalFcfa.toLocaleString("fr-FR")} FCFA\nÀ recevoir : ${cryptoReceived.toFixed(6)} ${crypto.unit}${payPart}\n\nWallet : ${walletAddr}\nEmail : ${email}`;
  }

  async function sendNotification() {
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    const selectedBuyOp = payOp ?? "";
    const buyOpLabel = PAYMENT_LABELS[selectedBuyOp] ?? "Crypto";
    const paysByMomo = selectedBuyOp === "mtn" || selectedBuyOp === "orange";
    const id = orderIdRef.current || makeId(`crypto-${cryptoId}`);
    orderIdRef.current = id;
    setSubmittedOrderId(id);
    const serviceFcfa = Math.round(direction === "sell" ? fcfaReceived : typedFcfa);
    const buyFee = direction === "buy" ? collectionFee(serviceFcfa, selectedBuyOp) : 0;
    const finalTotal = direction === "sell" ? serviceFcfa : serviceFcfa + buyFee;
    const qtyForOrder = direction === "sell" ? +cryptoQty.toFixed(6) : +cryptoReceived.toFixed(6);
    const sellOperator = receiveMode === "paypal" ? "PayPal" : op;
    const resolvedName = (direction === "sell" ? beneficiary.trim() : "") || accountName || email.split("@")[0];
    void persistContact({ name: resolvedName, email, phone: currentComposedPhone, syncProfile });
    const res = await submitDirectOrder({
      orderId: id,
      proofFile,
      payload: {
        userId: sessionUserId,
        clientName: resolvedName,
        clientEmail: email,
        clientPhone: momoPhone.replace(/\D/g, ""),
        paymentMethod: direction === "sell" ? sellOperator : buyOpLabel,
        collectionOperator: direction === "buy" && paysByMomo ? selectedBuyOp : undefined,
        items: [{
          name: direction === "sell" ? `Vente ${crypto.name} (${network})` : `Achat ${crypto.name} (${network})`,
          qty: 1,
          price: serviceFcfa,
          amount: direction === "sell"
            ? `${cryptoQty.toFixed(6)} ${crypto.unit} → ${fcfaReceived.toLocaleString("fr-FR")} FCFA`
            : `${serviceFcfa.toLocaleString("fr-FR")} FCFA → ${cryptoReceived.toFixed(6)} ${crypto.unit}`,
          details: buildDetails(),
        }],
        total: finalTotal,
        serviceTotal: serviceFcfa,
        operatorFee: buyFee > 0 ? buyFee : undefined,
        operatorFeeLabel: buyFee > 0 ? collectionFeeLabel(selectedBuyOp) : undefined,
        flow: direction,
        rate: direction === "sell" ? crypto.buyRate : crypto.sellRate,
        currency: fiat,
        sourceUrl: window.location.href,
        cryptoWallet: direction === "sell" ? (CRYPTO_WALLETS[cryptoId]?.[network] ?? "") : walletAddr.trim(),
        cryptoNetwork: network,
        cryptoQty: qtyForOrder,
        payoutOperator: direction === "sell" ? sellOperator : undefined,
        payoutPhone: direction === "sell" ? (receiveMode === "paypal" ? paypalPayout.trim() : `+237 ${momoPhone}`) : undefined,
        beneficiaryName: direction === "sell" ? beneficiary.trim() : undefined,
        paypalEmail: direction === "sell" && receiveMode === "paypal" ? paypalPayout.trim() : undefined,
      },
    });
    if (!res.ok && res.error) {
      showToast(res.error, "error");
    }
  }

  function handleAddToCart(event?: React.FormEvent) {
    event?.preventDefault();
    const errors = applyErrors();
    if (Object.keys(errors).length > 0) {
      showToast(Object.values(errors).filter(Boolean).join(" · "), "error");
      return;
    }
    void persistContact({ name: beneficiary || accountName || email.split("@")[0], email, phone: currentComposedPhone, syncProfile });
    const op = MOMO_OPERATORS.find(o => o.id === momoOp)?.name ?? momoOp;
    addItem({
      id: makeId(`crypto-${cryptoId}`),
      cardName: direction === "sell" ? `Vente ${crypto.name} (${network})` : `Achat ${crypto.name} (${network})`,
      amount: direction === "sell"
        ? `${cryptoQty.toFixed(6)} ${crypto.unit} → ${fcfaReceived.toLocaleString("fr-FR")} FCFA via ${op}`
        : `${typedFcfa.toLocaleString("fr-FR")} FCFA → ${cryptoReceived.toFixed(6)} ${crypto.unit}`,
      price: direction === "sell" ? fcfaReceived : typedFcfa,
      type: direction === "sell" ? "sell" : "buy",
      details: buildDetails(),
    });
    addEntry({
      service: `Crypto — ${direction === "sell" ? "Vente" : "Achat"} ${crypto.name}`,
      details: direction === "sell"
        ? `${cryptoQty.toFixed(6)} ${crypto.unit} → ${fcfaReceived.toLocaleString("fr-FR")} FCFA`
        : `${typedFcfa.toLocaleString("fr-FR")} FCFA → ${cryptoReceived.toFixed(6)} ${crypto.unit}`,
      amount: direction === "sell" ? fcfaReceived : typedFcfa,
      currency: "FCFA",
      status: "pending",
    });
    showToast(direction === "sell" ? t("c.added_sell", { name: crypto.name }) : t("c.added_buy", { name: crypto.name }), "success");
  }


  const inputCls  = "w-full px-4 py-3 rounded-2xl text-white text-sm outline-none transition-colors";
  const inputBase = { background: "var(--bg-elevated)", border: "1px solid var(--border)" };
  const inputErr  = { ...inputBase, borderColor: "#EF4444" };

  return (
    <div className="max-w-2xl lg:max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: "var(--text-muted)" }}>
        <a href="/services" className="hover:text-white transition-colors">{t("nav.services")}</a>
        <span>›</span>
        <span style={{ color: "var(--gold)" }}>{t("c.breadcrumb")}</span>
      </div>

      <h1 className="text-3xl font-black text-white mb-1">{t("p.crypto.title")}</h1>
      <p className="text-sm mb-8" style={{ color: "var(--text-secondary)" }}>
        {t("p.crypto.sub")}
      </p>

      {/* Direction toggle */}
      <div className="flex rounded-2xl p-1 mb-8" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        {(["sell", "buy"] as const).map(d => (
          <button
            key={d}
            onClick={() => { setDirection(d); setErrors({}); setAmount(""); }}
            className="flex-1 py-3 rounded-xl font-black text-sm transition-all"
            style={{
              background: direction === d ? "var(--gold)" : "transparent",
              color: direction === d ? "#0A0A0A" : "var(--text-secondary)",
            }}
          >
            {d === "sell" ? t("c.sell_tab") : t("c.buy_tab")}
          </button>
        ))}
      </div>

      {/* Crypto selector */}
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: "var(--text-muted)" }}>{t("c.choose_crypto")}</p>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {CRYPTO_RATES.map(c => (
            <button
              key={c.id}
              onClick={() => selectCrypto(c.id)}
              className="flex flex-col items-center gap-1 p-3 rounded-2xl text-center transition-all hover:-translate-y-0.5"
              style={{
                background: cryptoId === c.id ? c.color + "22" : "var(--bg-card)",
                border: `2px solid ${cryptoId === c.id ? c.color : "var(--border)"}`,
              }}
            >
              <span className="text-lg font-black" style={{ color: c.color }}>{c.icon}</span>
              <span className="text-xs font-black text-white">{c.name}</span>
              <span className="text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                {(direction === "sell" ? c.buyRate : c.sellRate).toLocaleString("fr-FR")} F
              </span>
            </button>
          ))}
        </div>
      </div>

      <form noValidate onSubmit={handleAddToCart} className="flex flex-col gap-5">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={direction + cryptoId}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
          className="flex flex-col gap-5"
        >
          {/* Network */}
          <Field label={t("c.network")}>
            <select value={network} onChange={e => setNetwork(e.target.value)} className={inputCls} style={inputBase}>
              {networks.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>

          {/* Amount */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {direction === "sell" ? "Montant à recevoir" : "Montant à payer"}
            </p>
            <div className="flex rounded-full p-0.5" style={{ background: "#1A1A1A", boxShadow: "0 0 0 1px rgba(201,168,76,0.35)" }}>
              {(["XAF", "USD"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => { setFiat(code); setAmount(""); setErrors((prev) => ({ ...prev, amount: "" })); }}
                  className="rounded-full px-3 py-1 text-xs font-black transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                  style={{ background: fiat === code ? "var(--gold)" : "transparent", color: fiat === code ? "#0A0A0A" : "#FFFFFF" }}
                >
                  {code === "XAF" ? "FCFA" : "USD"}
                </button>
              ))}
            </div>
          </div>
          <Field
            label={fiat === "USD" ? "Montant en USD" : "Montant en FCFA"}
            error={errors.amount}
          >
            <input
              type="number" min="0" step="any"
              placeholder={fiat === "USD" ? "ex: 100" : "ex: 50 000"}
              value={amount}
              onChange={e => { setAmount(e.target.value); setErrors(p => ({ ...p, amount: "" })); }}
              className={inputCls}
              style={errors.amount ? inputErr : inputBase}
            />
          </Field>

          {/* Tableau de calcul */}
          {numAmount > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-2xl p-4"
              style={{ background: crypto.color + "12", border: `1px solid ${crypto.color}44` }}
            >
              <p className="text-xs font-black uppercase tracking-wider mb-3" style={{ color: crypto.color }}>
                {t("common.calc_table")}
              </p>
              {direction === "sell" ? (
                <>
                  <CalcRow label={t("c.crypto_sent")} value={`${cryptoQty.toFixed(6)} ${crypto.unit}`} />
                  <CalcRow label={t("common.network")} value={network} />
                  <CalcRow label={t("c.buy_rate")} value={`1 ${crypto.unit} = ${crypto.buyRate.toLocaleString("fr-FR")} FCFA`} />
                  <CalcRow label="Commission" value={t("common.commission_0")} />
                  <CalcRow label={t("common.you_receive")} value={`${fcfaReceived.toLocaleString("fr-FR")} FCFA`} highlight />
                </>
              ) : (
                <>
                  <CalcRow label="Montant de base" value={`${buyBaseFcfa.toLocaleString("fr-FR")} FCFA`} />
                  <CalcRow label={t("common.network")} value={network} />
                  <CalcRow label={t("c.sell_rate")} value={`1 ${crypto.unit} = ${crypto.sellRate.toLocaleString("fr-FR")} FCFA`} />
                  <CalcRow
                    label="Commission"
                    value={
                      !payOp
                        ? "Selon opérateur"
                        : buyOperatorFee > 0
                          ? `${buyOperatorFee.toLocaleString("fr-FR")} FCFA (${buyOperatorFeeLabel})`
                          : "0 FCFA"
                    }
                  />
                  <CalcRow label={t("common.you_receive")} value={`${cryptoReceived.toFixed(6)} ${crypto.unit}`} highlight />
                  <div
                    className="mt-2 pt-2 flex items-center justify-between gap-3"
                    style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }}
                  >
                    <span className="text-xs font-black uppercase tracking-wider text-white">Total à payer</span>
                    <span className="text-lg font-black tabular-nums" style={{ color: "var(--gold)" }}>
                      {buyTotalFcfa.toLocaleString("fr-FR")} FCFA
                    </span>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* Email — commun aux deux directions */}
          <Field label={t("f.email")} error={errors.email}>
            <input
              type="email"
              placeholder={t("f.email.ph")}
              value={email}
              onChange={e => { setEmail(e.target.value); setErrors(p => ({ ...p, email: "" })); }}
              className={inputCls}
              style={errors.email ? inputErr : inputBase}
            />
          </Field>

          {/* SELL — extra fields */}
          {direction === "sell" && (
            <>
              {/* Wallet Chreol Empire à afficher */}
              {CRYPTO_WALLETS[cryptoId]?.[network] && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-2xl p-4"
                  style={{ background: "var(--gold)15", border: "1px solid var(--gold)44" }}
                >
                  <p className="text-xs font-black uppercase tracking-wider mb-2" style={{ color: "var(--gold)" }}>
                    {t("c.send_address")}
                  </p>
                  <p className="text-[11px] mb-3" style={{ color: "var(--text-secondary)" }}>
                    {t("common.network")} : <span className="font-bold text-white">{network}</span> — {t("c.verify_network")}
                  </p>
                  <div
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl"
                    style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
                  >
                    <span className="flex-1 text-xs font-mono text-white break-all select-all">
                      {CRYPTO_WALLETS[cryptoId][network]}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(CRYPTO_WALLETS[cryptoId][network])
                          .then(() => showToast(t("f.copied"), "success"))
                      }
                      className="shrink-0 text-xs px-2 py-1 rounded-lg font-bold hover:bg-white/10 transition-colors"
                      style={{ color: "var(--gold)" }}
                    >
                      {t("f.copy")}
                    </button>
                  </div>
                </motion.div>
              )}

              <Field label={t("c.txid")} error={errors.txid}>
                <input
                  type="text" placeholder={t("c.txid.ph")}
                  value={txid}
                  onChange={e => { setTxid(e.target.value); setErrors(p => ({ ...p, txid: "" })); }}
                  className={inputCls} style={errors.txid ? inputErr : inputBase}
                />
              </Field>
              <Field label={t("f.beneficiary")} error={errors.beneficiary}>
                <input
                  type="text" placeholder={t("f.fullname.ph")}
                  value={beneficiary}
                  onChange={e => { setBeneficiary(e.target.value); setErrors(p => ({ ...p, beneficiary: "" })); }}
                  className={inputCls} style={errors.beneficiary ? inputErr : inputBase}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: "momo" as const, label: "Mobile Money" },
                  { id: "paypal" as const, label: "PayPal" },
                ]).map(mode => (
                  <button
                    type="button"
                    key={mode.id}
                    onClick={() => setReceiveMode(mode.id)}
                    className="py-2.5 rounded-xl text-xs font-black"
                    style={{
                      background: receiveMode === mode.id ? "var(--gold)" : "var(--bg-card)",
                      color: receiveMode === mode.id ? "#000" : "var(--text-secondary)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              {receiveMode === "paypal" ? (
                <>
                  <PayInstruction kind="paypal" fcfa={fcfaReceived} direction="out" target={paypalPayout} onTarget={setPaypalPayout} />
                  {errors.paypalPayout && <p className="text-xs font-bold" style={{ color: "#FCA5A5" }}>{errors.paypalPayout}</p>}
                    <Field label="Téléphone de contact" error={errors.momoPhone}>
                    <input type="tel" placeholder="6XXXXXXXX" value={momoPhone}
                      maxLength={12}
                      aria-label="Téléphone de contact"
                      onChange={e => { setMomoPhone(e.target.value.replace(/\D/g, "")); setErrors(p => ({ ...p, momoPhone: "" })); }}
                      className="w-full px-4 py-3 rounded-2xl text-white text-sm outline-none"
                      style={errors.momoPhone ? inputErr : inputBase}
                    />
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
                        void persistContact({ name: beneficiary || accountName, email, phone: currentComposedPhone, syncProfile: true }).then((ok) => {
                          if (ok) {
                            setProfileSavedToast(true);
                            setTimeout(() => setProfileSavedToast(false), 3000);
                          }
                        });
                      }}
                    />
                  </Field>
                </>
              ) : (
              <Field label={t("f.momo_receive")} error={errors.momoPhone}>
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    {MOMO_OPERATORS.slice(0, 2).map(o => (
                      <button type="button" key={o.id} onClick={() => setMomoOp(o.id)}
                        className="flex-1 flex items-center gap-2 p-2.5 rounded-xl transition-all"
                        style={{ background: momoOp === o.id ? o.color + "20" : "var(--bg-card)", border: `2px solid ${momoOp === o.id ? o.color : "var(--border)"}` }}>
                        {o.image ? (
                          <div className="relative w-8 h-8 rounded-lg overflow-hidden shrink-0">
                            <Image src={o.image} alt={o.name} fill style={{ objectFit: "cover" }} unoptimized />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white text-xs shrink-0" style={{ background: o.color }}>
                            {o.name.slice(0, 1)}
                          </div>
                        )}
                        <span className="text-xs font-bold leading-tight" style={{ color: momoOp === o.id ? o.color : "var(--text-secondary)" }}>{o.name}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-stretch gap-2">
                    <span
                      className="px-3 py-3 rounded-2xl text-sm font-bold text-center w-20 shrink-0"
                      style={{ background: "var(--bg-elevated)", border: "2px solid var(--gold)", color: "var(--text-primary)" }}
                    >+237</span>
                    <input type="tel" placeholder="6XXXXXXXX" value={momoPhone}
                      maxLength={9}
                      aria-label="Numéro Mobile Money"
                      onChange={e => { setMomoPhone(e.target.value.replace(/\D/g, "")); setErrors(p => ({ ...p, momoPhone: "" })); }}
                      className="flex-1 px-4 py-3 rounded-2xl text-white text-sm outline-none"
                      style={errors.momoPhone ? inputErr : inputBase}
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
                      void persistContact({ name: beneficiary || accountName, email, phone: currentComposedPhone, syncProfile: true }).then((ok) => {
                        if (ok) {
                          setProfileSavedToast(true);
                          setTimeout(() => setProfileSavedToast(false), 3000);
                        }
                      });
                    }}
                  />
                </div>
              </Field>
              )}
              <div className="rounded-2xl p-3.5" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <PaymentProofField
                  fileName={proofFile?.name ?? ""}
                  error=""
                  onFile={setProofFile}
                />
              </div>
            </>
          )}

          {/* BUY — wallet */}
          {direction === "buy" && (
            <>
              <Field label={t("c.wallet_receive")} error={errors.walletAddr}>
                <div className="relative">
                  <input
                    type="text" placeholder={t("c.wallet.ph", { name: crypto.name, network })}
                    value={walletAddr}
                    onChange={e => { setWalletAddr(e.target.value); setErrors(p => ({ ...p, walletAddr: "" })); }}
                    className={inputCls + " pr-12"} style={errors.walletAddr ? inputErr : inputBase}
                    aria-invalid={Boolean(errors.walletAddr)}
                  />
                  {walletAddr && (
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(walletAddr).then(() => showToast("Adresse copiée !", "success"))}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs px-2 py-1 rounded-lg font-bold hover:bg-white/10 transition-colors"
                      style={{ color: "var(--gold)" }}
                    >
                      📋
                    </button>
                  )}
                </div>
              </Field>
              <Field label={t("f.phone_wa")} error={errors.momoPhone}>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="6XXXXXXXX"
                  value={momoPhone}
                  maxLength={12}
                  aria-invalid={Boolean(errors.momoPhone)}
                  onChange={e => { setMomoPhone(e.target.value.replace(/\D/g, "")); setErrors(p => ({ ...p, momoPhone: "" })); }}
                  className={inputCls}
                  style={errors.momoPhone ? inputErr : inputBase}
                />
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
              <PaymentMethodSelector
                value={payOp}
                onChange={(opId) => { setPayOp(opId); setErrors(p => ({ ...p, payOp: "" })); }}
                amount={buyBaseFcfa}
                motif={`Achat ${crypto.name} (${network})`}
                required
                error={errors.payOp}
                proofFile={proofFile}
                onProofFile={setProofFile}
                onInstructionLine={setPayLine}
              />
              {numAmount > 0 && (
                <div
                  className="rounded-2xl p-4 flex flex-col gap-1.5"
                  style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-strong)" }}
                >
                  <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
                    <span>Montant de base</span>
                    <span className="font-bold text-white tabular-nums">{buyBaseFcfa.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                  <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
                    <span>Commission{buyOperatorFee > 0 && buyOperatorFeeLabel ? ` (${buyOperatorFeeLabel})` : ""}</span>
                    <span className="font-bold text-white tabular-nums">
                      {!payOp
                        ? "Selon opérateur"
                        : `${buyOperatorFee.toLocaleString("fr-FR")} FCFA`}
                    </span>
                  </div>
                  <div
                    className="mt-1 pt-2 flex items-center justify-between"
                    style={{ borderTop: "1px solid var(--border)" }}
                  >
                    <span className="text-xs font-black uppercase tracking-wider text-white">Total à payer</span>
                    <span className="text-xl font-black tabular-nums" style={{ color: "var(--gold)" }}>
                      {buyTotalFcfa.toLocaleString("fr-FR")} FCFA
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>

      {Object.values(errors).some(Boolean) && (
        <ul className="rounded-2xl px-4 py-3 text-xs font-semibold" style={{ background: "#3F1515", color: "#FCA5A5" }}>
          {Object.entries(errors).filter(([, message]) => message).map(([key, message]) => (
            <li key={key}>{message}</li>
          ))}
        </ul>
      )}

      {/* Actions */}
      <div className="flex flex-col gap-3 mt-3">
        <button
          type="submit"
          className="w-full py-4 rounded-full font-black text-black text-sm transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
          style={{ background: "var(--gold)" }}
        >
          {t("btn.add_to_cart")}
        </button>
      </div>
      </form>

      <div className="flex flex-col gap-3 mt-3">
        <WAPopover
          onBeforeOpen={() => {
            const errs = applyErrors(direction === "buy");
            if (Object.keys(errs).length > 0) {
              showToast(Object.values(errs).filter(Boolean).join(" · "), "error");
              return false;
            }
            void sendNotification();
            return true;
          }}
          onAfterSend={() => setShowModal(true)}
          getMsg={buildMsgPlain}
          prefillPrenom={direction === "sell" ? beneficiary : email.split("@")[0]}
          className="w-full py-3 rounded-full font-black text-white text-sm flex items-center justify-center gap-2 transition-[opacity,transform] duration-150 ease-out hover:opacity-85 active:scale-[0.96]"
          style={{ background: "#25D366" }}
        >
          <Image src={IMAGES.whatsapp} alt="" width={20} height={20} unoptimized className="shrink-0" />
          {direction === "sell" ? t("btn.order_wa_direct") : t("btn.order_wa")}
        </WAPopover>
      </div>

      <OrderSuccessModal
        open={showModal}
        orderId={submittedOrderId}
        onClose={() => setShowModal(false)}
      />

      {/* Trust */}
      <div className="flex flex-wrap gap-3 mt-6 justify-center">
        {[["0%", "Commission"], ["15–30 min", "Traitement"], ["Sécurisé", "Mobile Money"]].map(([v, l]) => (
          <div key={l} className="flex items-center gap-2 text-xs px-3 py-2 rounded-full" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <span className="font-black" style={{ color: "var(--gold)" }}>{v}</span>
            <span style={{ color: "var(--text-secondary)" }}>{l}</span>
          </div>
        ))}
      </div>

      {/* How it works */}
      <div className="mt-8 rounded-2xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
        <button
          type="button"
          onClick={() => setHowOpen(p => !p)}
          className="w-full flex items-center justify-between px-5 py-4 font-bold text-sm text-white"
          style={{ background: "var(--bg-card)" }}
        >
          <span>Comment ça marche ?</span>
          <span style={{ color: "var(--gold)" }}>{howOpen ? "−" : "+"}</span>
        </button>
        {howOpen && (
          <div className="px-5 py-4 flex flex-col gap-3" style={{ background: "var(--bg-elevated)" }}>
            {(direction === "sell"
              ? ["Sélectionnez votre crypto et entrez le montant", "Envoyez la crypto à notre adresse et copiez le TxID", "Remplissez vos informations MoMo et ajoutez au panier", "Confirmez la commande — recevez vos FCFA en 15–30 min"]
              : ["Choisissez la crypto, le réseau et le montant FCFA", "Entrez votre adresse wallet de réception", "Ajoutez au panier et confirmez via WhatsApp", "Payez via MoMo — recevez votre crypto en 15–30 min"]
            ).map((s, i) => (
              <div key={i} className="flex items-start gap-3 text-sm" style={{ color: "var(--text-secondary)" }}>
                <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 mt-0.5" style={{ background: "var(--gold)", color: "#0A0A0A" }}>
                  {i + 1}
                </span>
                {s}
              </div>
            ))}
          </div>
        )}
      </div>
      <StepGuide title={t("c.guide_title")} steps={STEPS_CRYPTO} />
      <FAQ items={PAGE_FAQ} />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(PAGE_FAQ_SCHEMA) }} />
      <RelatedServices current="crypto" />
    </div>
  );
}
