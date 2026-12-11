"use client";

import React, { useMemo, useState } from "react";
import { Inter, Playfair_Display } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Folder,
  FolderOpen,
  History,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import {
  CONTACT,
  IMAGES,
  MTN_MONEY,
  ORANGE_MONEY_COMMERCE,
  collectionFee,
  collectionFeeLabel,
} from "@/lib/services";
import { useToast } from "@/components/Toast";
import TransferRatesModal from "@/components/TransferRatesModal";
import faq from "@/data/transfert-faq.json";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import PayInstruction from "@/components/PayInstruction";
import PaymentProofField from "@/components/PaymentProofField";
import RelatedServices from "@/components/RelatedServices";
import { useAccountContact } from "@/lib/useAccountContact";
import { useHistory } from "@/contexts/HistoryContext";
import { submitDirectOrder } from "@/lib/directOrder";
import { makeId } from "@/lib/uid";

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

interface CountryOption {
  name: string;
  flag: string;
  dial: string;
  networks: string[];
}

const COUNTRIES: CountryOption[] = [
  { name: "Cameroun", flag: "🇨🇲", dial: "+237", networks: ["MTN", "Orange", "ExpressUnion"] },
  { name: "Côte d'Ivoire", flag: "🇨🇮", dial: "+225", networks: ["Wave", "Orange", "MTN"] },
  { name: "Sénégal", flag: "🇸🇳", dial: "+221", networks: ["Wave", "Orange", "Free"] },
  { name: "Gabon", flag: "🇬🇦", dial: "+241", networks: ["MTN", "Orange", "GIMAC", "ExpressUnion"] },
  { name: "Congo Brazzaville", flag: "🇨🇬", dial: "+242", networks: ["MTN", "Orange", "ExpressUnion"] },
  { name: "RDC Kinshasa", flag: "🇨🇩", dial: "+243", networks: ["Vodacom", "Airtel", "Orange"] },
  { name: "Nigeria", flag: "🇳🇬", dial: "+234", networks: ["MTN", "Airtel", "Glo", "9Mobile"] },
  { name: "Bénin", flag: "🇧🇯", dial: "+229", networks: ["MTN", "Moov", "Flooz"] },
  { name: "Togo", flag: "🇹🇬", dial: "+228", networks: ["Moov", "TogoCell"] },
  { name: "Burkina Faso", flag: "🇧🇫", dial: "+226", networks: ["Orange", "Telecel"] },
  { name: "Mali", flag: "🇲🇱", dial: "+223", networks: ["Orange", "Orange Money"] },
  { name: "Ghana", flag: "🇬🇭", dial: "+233", networks: ["MTN", "Vodafone"] },
  { name: "Rwanda", flag: "🇷🇼", dial: "+250", networks: ["MTN", "Airtel"] },
  { name: "Kenya", flag: "🇰🇪", dial: "+254", networks: ["M-Pesa", "Airtel"] },
  { name: "Tanzanie", flag: "🇹🇿", dial: "+255", networks: ["Vodacom", "Airtel"] },
  { name: "Ouganda", flag: "🇺🇬", dial: "+256", networks: ["MTN", "Airtel"] },
  { name: "Tunisie", flag: "🇹🇳", dial: "+216", networks: ["Orange", "Ooredoo"] },
  { name: "Liberia", flag: "🇱🇷", dial: "+231", networks: ["Lonestar", "MTN"] },
];

type PayMethodId = "mtn" | "orange" | "crypto";

const PAY_METHOD_OPTIONS: { id: PayMethodId; label: string; badge: string; image: string; color: string }[] = [
  { id: "mtn", label: "MTN MoMo", badge: "+1,5% frais opérateur", image: IMAGES.mtn, color: "#FFC107" },
  { id: "orange", label: "Orange Money", badge: "+1% frais opérateur", image: IMAGES.orange, color: "#FF6600" },
  { id: "crypto", label: "Crypto", badge: "USDT · BTC · SOL · 0% collecte", image: IMAGES.crypto, color: "#25D366" },
];

const QUICK_AMOUNTS = [10000, 25000, 50000, 100000, 200000];

const STEPS_META = [
  { num: 1 as const, label: "Destinataire" },
  { num: 2 as const, label: "Montant" },
  { num: 3 as const, label: "Paiement" },
];

/** Barème officiel des frais de transfert CHREOL EMPIRE. */
function computeFee(amountValue: number): number | null {
  if (!amountValue || Number.isNaN(amountValue)) return 0;
  if (amountValue <= 25000) return 2500;
  if (amountValue <= 50000) return 3500;
  if (amountValue <= 100000) return 5000;
  if (amountValue <= 200000) return 8000;
  if (amountValue <= 300000) return 10000;
  if (amountValue <= 500000) return Math.round(amountValue * 0.03);
  if (amountValue <= 1000000) return Math.round(amountValue * 0.028);
  return null;
}

function OperatorLogo({ operator }: { operator: string }) {
  const low = operator.toLowerCase();
  if (low.includes("mtn")) {
    return (
      <span className="relative h-7 w-7 overflow-hidden rounded-full bg-white shrink-0">
        <Image src={IMAGES.mtn} alt="MTN MoMo" fill sizes="28px" className="object-cover" />
      </span>
    );
  }
  if (low.includes("orange")) {
    return (
      <span className="relative h-7 w-7 overflow-hidden rounded-full bg-white shrink-0">
        <Image src={IMAGES.orange} alt="Orange Money" fill sizes="28px" className="object-cover" />
      </span>
    );
  }
  if (low.includes("wave")) {
    return (
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
        style={{ background: "linear-gradient(135deg, #1DC8F2 0%, #0EA5E9 100%)" }}
        aria-hidden="true"
      >
        W
      </span>
    );
  }
  if (low.includes("express")) {
    return (
      <span className="relative h-7 w-7 overflow-hidden rounded-full bg-white shrink-0">
        <Image src={IMAGES.expressUnion} alt="Express Union" fill sizes="28px" className="object-cover" />
      </span>
    );
  }
  if (low.includes("gimac")) {
    return (
      <span className="relative h-7 w-7 overflow-hidden rounded-full bg-white shrink-0">
        <Image src={IMAGES.gimac} alt="GIMAC" fill sizes="28px" className="object-contain p-0.5" />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C59A4A]/20 text-[11px] font-black text-[#C59A4A]">
      {operator.slice(0, 2).toUpperCase()}
    </span>
  );
}

export default function TransfertPage() {
  const { showToast } = useToast();
  const { addEntry } = useHistory();
  const {
    authenticated,
    sessionUserId,
    accountName,
    accountEmail,
    accountPhone,
    profileSaving,
    persistContact,
  } = useAccountContact();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Étape 1 — Destinataire
  const [countryName, setCountryName] = useState("Cameroun");
  const selectedCountry = useMemo(
    () => COUNTRIES.find((c) => c.name === countryName) ?? COUNTRIES[0],
    [countryName],
  );
  const [beneficiaryOperator, setBeneficiaryOperator] = useState("MTN");
  const [dialCode, setDialCode] = useState("+237");
  const [beneficiaryPhone, setBeneficiaryPhone] = useState("");
  const [beneficiaryName, setBeneficiaryName] = useState("");

  // Étape 2 — Montant
  const [amount, setAmount] = useState("");

  // Étape 3 — Paiement & Expéditeur
  const [payMethod, setPayMethod] = useState<PayMethodId>("mtn");
  const [senderNameOverride, setSenderNameOverride] = useState<string | null>(null);
  const [senderPhoneOverride, setSenderPhoneOverride] = useState<string | null>(null);
  const [senderEmailOverride, setSenderEmailOverride] = useState<string | null>(null);
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [cryptoInstructionLine, setCryptoInstructionLine] = useState("");

  // État validation & soumission
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedOrder, setSubmittedOrder] = useState<{
    orderId: string;
    total: number;
    amount: number;
    fee: number;
    opFee: number;
    payLabel: string;
    recipientLine: string;
  } | null>(null);

  // Tiroirs informatifs
  const [ratesOpen, setRatesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);

  const senderName = senderNameOverride ?? accountName;
  const senderPhone = senderPhoneOverride ?? accountPhone;
  const senderEmail = senderEmailOverride ?? accountEmail;

  // Opérateurs proposés : toujours MTN, Orange, Wave + éventuels opérateurs locaux du pays
  const operatorChoices = useMemo(() => {
    const core = ["MTN", "Orange", "Wave"];
    const extras = selectedCountry.networks.filter((net) => !core.includes(net));
    return [...core, ...extras];
  }, [selectedCountry]);

  const amountNum = Number(amount || 0);
  const transferFee = computeFee(amountNum);
  const serviceTotal = transferFee === null ? 0 : amountNum + (transferFee || 0);
  const opFee = payMethod === "mtn" || payMethod === "orange" ? collectionFee(serviceTotal, payMethod) : 0;
  const finalTotal = serviceTotal + opFee;

  function handleCountryChange(nextName: string) {
    setCountryName(nextName);
    const nextCountry = COUNTRIES.find((c) => c.name === nextName) ?? COUNTRIES[0];
    setDialCode(nextCountry.dial);
    if (!nextCountry.networks.includes(beneficiaryOperator) && !["MTN", "Orange", "Wave"].includes(beneficiaryOperator)) {
      setBeneficiaryOperator(nextCountry.networks[0] ?? "MTN");
    }
    setStepErrors((prev) => ({ ...prev, country: "" }));
  }

  function validateStep1(): boolean {
    const errs: Record<string, string> = {};
    const digits = beneficiaryPhone.replace(/\D/g, "");
    if (!countryName) errs.country = "Veuillez choisir un pays.";
    if (!beneficiaryOperator) errs.operator = "Veuillez choisir un opérateur.";
    if (digits.length < 6 || digits.length > 15) {
      errs.beneficiaryPhone = "Entrez un numéro valide (6 à 15 chiffres).";
    }
    if (!beneficiaryName.trim()) {
      errs.beneficiaryName = "Entrez le nom complet du destinataire.";
    }
    setStepErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast(Object.values(errs)[0], "error");
      return false;
    }
    return true;
  }

  function validateStep2(): boolean {
    const errs: Record<string, string> = {};
    if (!amount || Number.isNaN(amountNum) || amountNum <= 0) {
      errs.amount = "Indiquez le montant en FCFA que le destinataire doit recevoir.";
    } else if (transferFee === null) {
      errs.amount = "Pour plus de 1 000 000 FCFA, contactez-nous directement sur WhatsApp pour un tarif VIP.";
    }
    setStepErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast(Object.values(errs)[0], "error");
      return false;
    }
    return true;
  }

  function validateStep3(): boolean {
    const errs: Record<string, string> = {};
    if (!senderName.trim()) errs.senderName = "Votre nom est requis.";
    const cleanPhone = senderPhone.replace(/\s+/g, "");
    if (!cleanPhone || !/^\+?\d{7,15}$/.test(cleanPhone)) {
      errs.senderPhone = "Votre numéro WhatsApp est requis (ex: +2376XXXXXXXX).";
    }
    if (senderEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(senderEmail.trim())) {
      errs.senderEmail = "Adresse email invalide.";
    }
    setStepErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast(Object.values(errs)[0], "error");
      return false;
    }
    return true;
  }

  function goStep(target: 1 | 2 | 3) {
    if (target === 2 && step === 1 && !validateStep1()) return;
    if (target === 3) {
      if (step === 1 && (!validateStep1() || !validateStep2())) return;
      if (step === 2 && !validateStep2()) return;
    }
    setStepErrors({});
    setStep(target);
  }

  function copyValue(text: string, label: string) {
    try {
      navigator.clipboard.writeText(text);
      showToast(`${label} copié`, "success");
    } catch {
      showToast("Copie impossible, veuillez copier manuellement.", "error");
    }
  }

  const fullRecipientPhone = `${dialCode.trim()} ${beneficiaryPhone.replace(/\s+/g, "").trim()}`.trim();
  const activePayMeta = PAY_METHOD_OPTIONS.find((m) => m.id === payMethod) ?? PAY_METHOD_OPTIONS[0];

  async function handleConfirmSend(e: React.FormEvent) {
    e.preventDefault();
    if (!validateStep1() || !validateStep2() || !validateStep3() || transferFee === null) return;

    setSubmitting(true);
    const orderId = makeId("transfert");
    const cleanEmail = senderEmail.trim().toLowerCase();
    const cleanSenderPhone = senderPhone.trim();

    try {
      void persistContact({
        name: senderName.trim(),
        email: cleanEmail,
        phone: cleanSenderPhone,
        syncProfile,
      });

      const detailsLines = [
        `Pays : ${selectedCountry.flag} ${selectedCountry.name}`,
        `Opérateur destinataire : ${beneficiaryOperator}`,
        `Numéro destinataire : ${fullRecipientPhone}`,
        `Nom du destinataire : ${beneficiaryName.trim()}`,
        `Montant reçu : ${amountNum.toLocaleString("fr-FR")} FCFA`,
        payMethod === "crypto" && cryptoInstructionLine ? cryptoInstructionLine : "",
      ]
        .filter(Boolean)
        .join(" | ");

      const result = await submitDirectOrder({
        orderId,
        proofFile,
        payload: {
          userId: sessionUserId,
          clientName: senderName.trim(),
          clientEmail: cleanEmail,
          clientPhone: cleanSenderPhone,
          paymentMethod: activePayMeta.label,
          collectionOperator: payMethod === "mtn" || payMethod === "orange" ? payMethod : undefined,
          items: [
            {
              name: `Transfert d'argent — ${selectedCountry.name}`,
              qty: 1,
              price: amountNum,
              amount: `${amountNum.toLocaleString("fr-FR")} FCFA → ${beneficiaryName.trim()} (${beneficiaryOperator})`,
              details: detailsLines,
            },
          ],
          total: finalTotal,
          serviceTotal,
          commission: transferFee,
          commissionLabel: "Frais de transfert",
          operatorFee: opFee > 0 ? opFee : undefined,
          operatorFeeLabel: opFee > 0 ? collectionFeeLabel(payMethod) : undefined,
          sourceUrl: typeof window !== "undefined" ? window.location.href : "",
        },
      });

      if (!result.ok) {
        showToast(result.error || "Erreur lors de l'enregistrement du transfert.", "error");
        return;
      }

      addEntry({
        orderId,
        service: `Transfert — ${selectedCountry.name}`,
        details: `${amountNum.toLocaleString("fr-FR")} FCFA → ${beneficiaryName.trim()} (${beneficiaryOperator})`,
        amount: finalTotal,
        currency: "FCFA",
        status: "pending",
        invoice: false,
      });

      setSubmittedOrder({
        orderId,
        total: finalTotal,
        amount: amountNum,
        fee: transferFee,
        opFee,
        payLabel: activePayMeta.label,
        recipientLine: `${beneficiaryName.trim()} (${beneficiaryOperator} · ${fullRecipientPhone})`,
      });
      showToast("Transfert enregistré avec succès !", "success");
    } catch {
      showToast("Une erreur est survenue lors de l'envoi. Veuillez réessayer.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  function resetWizard() {
    setSubmittedOrder(null);
    setProofFile(null);
    setAmount("");
    setBeneficiaryPhone("");
    setBeneficiaryName("");
    setStepErrors({});
    setStep(1);
  }

  const whatsappTransferUrl = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(
    `Bonjour CHREOL EMPIRE,\nJe viens d'initier un transfert d'argent (${submittedOrder ? `Réf ${submittedOrder.orderId}` : ""}) :\nMontant envoyé : ${amountNum.toLocaleString("fr-FR")} FCFA\nDestinataire : ${beneficiaryName.trim()} (${selectedCountry.name} · ${beneficiaryOperator} · ${fullRecipientPhone})\nMode de paiement : ${activePayMeta.label}\nTotal à régler : ${finalTotal.toLocaleString("fr-FR")} FCFA`,
  )}`;

  const fieldStyle: React.CSSProperties = {
    background: "#0B0B0B",
    color: "#FFFFFF",
    border: "1px solid rgba(197, 154, 74, 0.32)",
  };

  return (
    <div
      className={`min-h-screen text-white ${inter.className}`}
      style={{
        background: "linear-gradient(180deg, #0A0A0A 0%, #15110A 45%, #0A0A0A 100%)",
      }}
    >
      <div className="max-w-3xl mx-auto px-4 py-8 sm:py-10">
        <TransferRatesModal />

        {/* En-tête héro sobre Noir & Or */}
        <section className="relative isolate overflow-hidden rounded-2xl mb-6 min-h-[220px] sm:min-h-[250px] flex items-end border border-[#C59A4A]/30">
          <Image
            src="/assets/Chreol%20Empire%20Transfert.png"
            alt="Chreol Empire Transfer : envoi d'argent vers l'Afrique"
            fill
            priority
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover object-center opacity-55"
          />
          <div
            className="absolute inset-0 -z-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(10,10,10,0.35) 0%, rgba(10,10,10,0.85) 65%, #0A0A0A 100%)",
            }}
          />
          <div className="relative z-10 p-6 sm:p-8 w-full">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C59A4A]/40 bg-[#C59A4A]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#C59A4A] mb-3">
              <ShieldCheck size={14} /> 18 destinations · Rapide &amp; Sécurisé
            </span>
            <h1 className={`${playfair.className} text-3xl sm:text-4xl font-bold text-white leading-tight`}>
              Transfert d&apos;Argent Express
            </h1>
            <p className="mt-2 text-sm sm:text-base text-white/75 max-w-xl">
              Envoyez de l&apos;argent en 3 étapes simples vers MTN, Orange Money ou Wave partout en Afrique.
            </p>
          </div>
        </section>

        {/* Carte principale : Wizard 3 étapes ou Confirmation */}
        <section className="rounded-2xl bg-[#111111] border border-[#C59A4A]/30 p-5 sm:p-7 mb-6 shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
          {submittedOrder ? (
            <div className="text-center py-4 space-y-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#C59A4A]/15 border border-[#C59A4A]/40 text-[#C59A4A]">
                <CheckCircle2 size={34} />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#C59A4A]">
                  Demande enregistrée
                </p>
                <h2 className={`${playfair.className} text-2xl sm:text-3xl font-bold text-white mt-1`}>
                  Votre transfert est en cours de traitement
                </h2>
                <p className="mt-2 text-sm text-white/70">
                  Référence : <strong className="font-mono text-white">#{submittedOrder.orderId.slice(-8).toUpperCase()}</strong>
                </p>
              </div>

              <div className="rounded-2xl bg-[#0A0A0A] border border-[#C59A4A]/30 p-4 text-left text-sm space-y-2">
                <div className="flex justify-between gap-3">
                  <span className="text-white/60">Destinataire</span>
                  <span className="font-semibold text-white text-right">{submittedOrder.recipientLine}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-white/60">Montant reçu</span>
                  <span className="font-bold text-[#C59A4A] tabular-nums">{submittedOrder.amount.toLocaleString("fr-FR")} FCFA</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-white/60">Frais de transfert</span>
                  <span className="text-white tabular-nums">{submittedOrder.fee.toLocaleString("fr-FR")} FCFA</span>
                </div>
                {submittedOrder.opFee > 0 && (
                  <div className="flex justify-between gap-3">
                    <span className="text-white/60">Frais opérateur</span>
                    <span className="text-white tabular-nums">{submittedOrder.opFee.toLocaleString("fr-FR")} FCFA</span>
                  </div>
                )}
                <div className="pt-2 border-t border-white/10 flex justify-between gap-3 font-bold">
                  <span className="text-white">Total ({submittedOrder.payLabel})</span>
                  <span className="text-[#C59A4A] tabular-nums">{submittedOrder.total.toLocaleString("fr-FR")} FCFA</span>
                </div>
              </div>

              <p className="text-xs text-white/60">
                Un email de confirmation et une notification ont été transmis à notre équipe. Vous pouvez suivre l&apos;avancement en direct depuis votre historique.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Link
                  href="/historique"
                  className="flex-1 min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#C59A4A] px-5 py-3 text-sm font-extrabold text-black transition-opacity hover:opacity-90"
                >
                  <History size={18} />
                  Voir mon historique
                </Link>
                <a
                  href={whatsappTransferUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl border border-[#25D366]/50 bg-[#25D366]/10 px-5 py-3 text-sm font-bold text-[#25D366] transition-opacity hover:opacity-90"
                >
                  <MessageCircle size={18} />
                  Support WhatsApp
                </a>
              </div>

              <button
                type="button"
                onClick={resetWizard}
                className="text-xs font-semibold text-white/60 underline underline-offset-4 hover:text-white"
              >
                Faire un autre transfert
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmSend}>
              {/* Barre de progression 3 étapes */}
              <div className="mb-7">
                <div className="grid grid-cols-3 gap-2">
                  {STEPS_META.map((item) => {
                    const active = step === item.num;
                    const done = step > item.num;
                    return (
                      <button
                        key={item.num}
                        type="button"
                        onClick={() => {
                          if (item.num < step) setStep(item.num);
                          else if (item.num > step) goStep(item.num);
                        }}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-all border ${
                          active
                            ? "bg-[#C59A4A]/15 border-[#C59A4A] text-white"
                            : done
                              ? "bg-[#C59A4A]/10 border-[#C59A4A]/40 text-[#C59A4A]"
                              : "bg-[#0A0A0A] border-white/10 text-white/45"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                            active || done ? "bg-[#C59A4A] text-black" : "bg-white/10 text-white/60"
                          }`}
                        >
                          {done ? <Check size={13} strokeWidth={3} /> : item.num}
                        </span>
                        <span className="text-xs font-bold truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ÉTAPE 1 : DESTINATAIRE */}
              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <h2 className={`${playfair.className} text-2xl font-bold text-white`}>
                      Qui reçoit l&apos;argent ?
                    </h2>
                    <p className="text-xs sm:text-sm text-white/60 mt-1">
                      Choisissez simplement le pays, le réseau et le numéro du bénéficiaire.
                    </p>
                  </div>

                  {/* Pays avec drapeaux */}
                  <div>
                    <label htmlFor="transfer-country" className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      1. Pays de destination
                    </label>
                    <select
                      id="transfer-country"
                      value={countryName}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      className="w-full min-h-12 rounded-xl px-4 text-sm font-semibold outline-none"
                      style={fieldStyle}
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.flag} {c.name} ({c.dial})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Boutons opérateur avec logos */}
                  <div>
                    <span className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      2. Opérateur de réception
                    </span>
                    <div className="grid grid-cols-3 gap-2.5">
                      {operatorChoices.map((op) => {
                        const selected = beneficiaryOperator === op;
                        return (
                          <button
                            key={op}
                            type="button"
                            onClick={() => {
                              setBeneficiaryOperator(op);
                              setStepErrors((p) => ({ ...p, operator: "" }));
                            }}
                            className={`flex items-center gap-2.5 rounded-2xl px-3 py-3 text-left transition-all border ${
                              selected
                                ? "bg-[#C59A4A]/15 border-[#C59A4A] text-white shadow-[0_0_0_1px_rgba(197,154,74,0.4)]"
                                : "bg-[#0A0A0A] border-white/10 text-white/75 hover:border-[#C59A4A]/40"
                            }`}
                          >
                            <OperatorLogo operator={op} />
                            <span className="text-xs sm:text-sm font-bold truncate">{op}</span>
                          </button>
                        );
                      })}
                    </div>
                    {stepErrors.operator && (
                      <p className="mt-1.5 text-xs text-red-400">{stepErrors.operator}</p>
                    )}
                  </div>

                  {/* Téléphone destinataire avec indicatif pré-rempli */}
                  <div>
                    <label htmlFor="transfer-beneficiary-phone" className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      3. Téléphone du destinataire
                    </label>
                    <div className="flex items-stretch gap-2">
                      <div
                        className="flex items-center gap-1.5 rounded-xl px-3.5 text-sm font-bold text-[#C59A4A] shrink-0"
                        style={fieldStyle}
                        aria-label="Indicatif pays"
                      >
                        <span>{selectedCountry.flag}</span>
                        <input
                          type="text"
                          aria-label="Indicatif téléphonique"
                          value={dialCode}
                          onChange={(e) => setDialCode(e.target.value)}
                          className="w-12 bg-transparent text-white font-bold tabular-nums outline-none"
                        />
                      </div>
                      <input
                        id="transfer-beneficiary-phone"
                        type="tel"
                        inputMode="numeric"
                        value={beneficiaryPhone}
                        onChange={(e) => {
                          setBeneficiaryPhone(e.target.value.replace(/[^\d\s]/g, ""));
                          setStepErrors((p) => ({ ...p, beneficiaryPhone: "" }));
                        }}
                        placeholder="Ex: 677889900"
                        className="flex-1 min-h-12 rounded-xl px-4 text-base font-semibold tabular-nums outline-none"
                        style={fieldStyle}
                      />
                    </div>
                    {stepErrors.beneficiaryPhone && (
                      <p className="mt-1.5 text-xs text-red-400">{stepErrors.beneficiaryPhone}</p>
                    )}
                  </div>

                  {/* Nom du destinataire */}
                  <div>
                    <label htmlFor="transfer-beneficiary-name" className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      4. Nom du destinataire
                    </label>
                    <input
                      id="transfer-beneficiary-name"
                      type="text"
                      value={beneficiaryName}
                      onChange={(e) => {
                        setBeneficiaryName(e.target.value);
                        setStepErrors((p) => ({ ...p, beneficiaryName: "" }));
                      }}
                      placeholder="Nom complet tel qu'affiché sur le compte"
                      className="w-full min-h-12 rounded-xl px-4 text-base font-medium outline-none"
                      style={fieldStyle}
                    />
                    {stepErrors.beneficiaryName && (
                      <p className="mt-1.5 text-xs text-red-400">{stepErrors.beneficiaryName}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => goStep(2)}
                    className="w-full min-h-13 rounded-2xl bg-[#C59A4A] px-6 py-4 text-base font-extrabold text-black inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                  >
                    Suivant <ArrowRight size={18} />
                  </button>
                </div>
              )}

              {/* ÉTAPE 2 : MONTANT */}
              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <h2 className={`${playfair.className} text-2xl font-bold text-white`}>
                      Combien souhaitez-vous envoyer ?
                    </h2>
                    <p className="text-xs sm:text-sm text-white/60 mt-1">
                      Destinataire : <strong className="text-white">{beneficiaryName}</strong> ({selectedCountry.flag} {beneficiaryOperator})
                    </p>
                  </div>

                  <div>
                    <label htmlFor="transfer-amount" className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      Montant reçu par le destinataire (FCFA)
                    </label>
                    <div className="relative">
                      <input
                        id="transfer-amount"
                        type="text"
                        inputMode="numeric"
                        value={amount}
                        onChange={(e) => {
                          setAmount(e.target.value.replace(/[^0-9]/g, ""));
                          setStepErrors((p) => ({ ...p, amount: "" }));
                        }}
                        placeholder="50000"
                        className={`${playfair.className} w-full rounded-2xl px-5 py-4 pr-20 text-3xl sm:text-4xl font-bold tabular-nums outline-none`}
                        style={fieldStyle}
                      />
                      <span className="absolute right-5 top-1/2 -translate-y-1/2 text-sm font-extrabold text-[#C59A4A]">
                        FCFA
                      </span>
                    </div>
                    {stepErrors.amount && (
                      <p className="mt-1.5 text-xs text-red-400">{stepErrors.amount}</p>
                    )}

                    {/* Raccourcis rapides */}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {QUICK_AMOUNTS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setAmount(String(val));
                            setStepErrors((p) => ({ ...p, amount: "" }));
                          }}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold tabular-nums border transition-colors ${
                            amountNum === val
                              ? "bg-[#C59A4A] text-black border-[#C59A4A]"
                              : "bg-[#0A0A0A] text-white/75 border-white/15 hover:border-[#C59A4A]/50"
                          }`}
                        >
                          {val.toLocaleString("fr-FR")} F
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Encart calcul en temps réel */}
                  <div className="rounded-2xl bg-[#0A0A0A] border border-[#C59A4A]/35 p-5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-white/75">Montant reçu par {beneficiaryName}</span>
                      <span className={`${playfair.className} text-xl sm:text-2xl font-bold text-[#C59A4A] tabular-nums`}>
                        {amountNum > 0 ? `${amountNum.toLocaleString("fr-FR")} FCFA` : "0 FCFA"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-white/65">Frais de transfert</span>
                      <span className="font-bold text-white tabular-nums">
                        {transferFee === null
                          ? "Tarif personnalisé (> 1M FCFA)"
                          : `${transferFee.toLocaleString("fr-FR")} FCFA`}
                      </span>
                    </div>
                    {transferFee !== null && amountNum > 0 && (
                      <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
                        <span className="text-sm font-bold text-white">Total hors frais opérateur</span>
                        <span className="text-lg font-extrabold text-white tabular-nums">
                          {serviceTotal.toLocaleString("fr-FR")} FCFA
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="min-h-13 rounded-2xl border border-[#C59A4A]/35 bg-[#0A0A0A] px-5 py-4 text-sm font-bold text-white/85 inline-flex items-center justify-center gap-2 hover:border-[#C59A4A]"
                    >
                      <ArrowLeft size={16} /> Retour
                    </button>
                    <button
                      type="button"
                      onClick={() => goStep(3)}
                      className="flex-1 min-h-13 rounded-2xl bg-[#C59A4A] px-6 py-4 text-base font-extrabold text-black inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                    >
                      Suivant <ArrowRight size={18} />
                    </button>
                  </div>
                </div>
              )}

              {/* ÉTAPE 3 : PAIEMENT */}
              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h2 className={`${playfair.className} text-2xl font-bold text-white`}>
                      Comment souhaitez-vous payer ?
                    </h2>
                    <p className="text-xs sm:text-sm text-white/60 mt-1">
                      Sélectionnez votre mode de règlement pour voir les instructions exactes.
                    </p>
                  </div>

                  {/* Récapitulatif clair */}
                  <div className="rounded-2xl bg-[#C59A4A]/10 border border-[#C59A4A]/45 p-4 text-sm">
                    <p className="text-white font-medium leading-relaxed">
                      Vous envoyez{" "}
                      <strong className="text-[#C59A4A] font-extrabold tabular-nums">
                        {amountNum.toLocaleString("fr-FR")} FCFA
                      </strong>{" "}
                      à <strong className="text-white">{beneficiaryName}</strong> via{" "}
                      <strong className="text-[#C59A4A]">{beneficiaryOperator}</strong> ({selectedCountry.flag} {selectedCountry.name} · {fullRecipientPhone}).
                    </p>
                    <p className="mt-1.5 text-xs text-white/70 tabular-nums">
                      Frais de transfert : <strong>{(transferFee ?? 0).toLocaleString("fr-FR")} FCFA</strong>
                      {opFee > 0 ? ` · ${collectionFeeLabel(payMethod)} : ${opFee.toLocaleString("fr-FR")} FCFA` : ""}
                      {" · "}
                      <span className="text-[#C59A4A] font-bold">Total à payer : {finalTotal.toLocaleString("fr-FR")} FCFA</span>
                    </p>
                  </div>

                  {/* Choix MTN, Orange, Crypto */}
                  <div>
                    <span className="block text-xs font-bold uppercase tracking-wider text-[#C59A4A] mb-2">
                      Mode de paiement
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {PAY_METHOD_OPTIONS.map((opt) => {
                        const selected = payMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPayMethod(opt.id)}
                            className={`flex items-center gap-3 rounded-2xl p-3.5 text-left transition-all border ${
                              selected
                                ? "bg-[#C59A4A]/15 border-[#C59A4A] shadow-[0_0_0_1px_rgba(197,154,74,0.45)]"
                                : "bg-[#0A0A0A] border-white/10 hover:border-[#C59A4A]/40"
                            }`}
                          >
                            <span className="relative h-9 w-9 overflow-hidden rounded-xl bg-white shrink-0">
                              <Image src={opt.image} alt={opt.label} fill sizes="36px" className="object-cover" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-extrabold text-white truncate">{opt.label}</p>
                              <p className="text-[11px] text-white/60 truncate">{opt.badge}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Instructions inline dès sélection */}
                  {payMethod === "mtn" && (
                    <div className="rounded-2xl p-4 text-xs space-y-2" style={{ background: "#FFC10714", border: "1px solid #FFC10755" }}>
                      <p className="font-black text-sm" style={{ color: "#FFC107" }}>
                        Dépôt MTN Mobile Money
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-white/85">
                        <div>
                          <p>
                            Numéro de dépôt : <strong className="text-white text-sm tabular-nums">{MTN_MONEY.phoneDisplay}</strong>
                          </p>
                          <p className="mt-0.5 text-white/70">
                            Titulaire : <strong className="text-white">{MTN_MONEY.accountName}</strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyValue(MTN_MONEY.phoneDisplay.replace(/\s+/g, ""), "Numéro MTN")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
                        >
                          <Copy size={13} /> Copier
                        </button>
                      </div>
                      <p className="font-extrabold text-sm text-white tabular-nums pt-1 border-t border-white/10">
                        Total exact à déposer : <span className="text-[#FFC107]">{finalTotal.toLocaleString("fr-FR")} FCFA</span>
                        <span className="font-normal text-white/65"> (dont {collectionFeeLabel("mtn")} : {opFee.toLocaleString("fr-FR")} F)</span>
                      </p>
                    </div>
                  )}

                  {payMethod === "orange" && (
                    <div className="rounded-2xl p-4 text-xs space-y-2" style={{ background: "#FF660014", border: "1px solid #FF660055" }}>
                      <p className="font-black text-sm" style={{ color: "#FF6600" }}>
                        Paiement Orange Money (Scan &amp; Pay / Max it)
                      </p>
                      <div className="flex items-start gap-3">
                        <a
                          href={ORANGE_MONEY_COMMERCE.image}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 block bg-white"
                        >
                          <Image src={ORANGE_MONEY_COMMERCE.image} alt="QR Orange Money" fill style={{ objectFit: "contain" }} unoptimized />
                        </a>
                        <div className="flex flex-col gap-1 text-white/80 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p>
                              Code marchand : <strong className="text-white tabular-nums">{ORANGE_MONEY_COMMERCE.merchantCode}</strong> ({ORANGE_MONEY_COMMERCE.merchantName})
                            </p>
                            <button
                              type="button"
                              onClick={() => copyValue(ORANGE_MONEY_COMMERCE.merchantCode, "Code marchand")}
                              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-white hover:bg-white/20"
                            >
                              <Copy size={12} /> Copier
                            </button>
                          </div>
                          <p>
                            USSD : <strong className="tabular-nums" style={{ color: "#FF6600" }}>{ORANGE_MONEY_COMMERCE.ussd}</strong>
                          </p>
                          <p className="font-extrabold text-sm text-white tabular-nums pt-1">
                            Total exact à régler : <span style={{ color: "#FF6600" }}>{finalTotal.toLocaleString("fr-FR")} FCFA</span>
                            <span className="font-normal text-white/65"> (dont {collectionFeeLabel("orange")} : {opFee.toLocaleString("fr-FR")} F)</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {payMethod === "crypto" && (
                    <PayInstruction
                      kind="crypto"
                      fcfa={serviceTotal}
                      direction="in"
                      onLine={setCryptoInstructionLine}
                    />
                  )}

                  {/* Coordonnées expéditeur */}
                  <div className="rounded-2xl bg-[#0A0A0A] border border-white/10 p-4 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#C59A4A]">
                      Vos coordonnées (Expéditeur)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="sender-name" className="block text-[11px] text-white/60 mb-1">
                          Votre nom complet
                        </label>
                        <input
                          id="sender-name"
                          type="text"
                          value={senderName}
                          onChange={(e) => {
                            setSenderNameOverride(e.target.value);
                            setStepErrors((p) => ({ ...p, senderName: "" }));
                          }}
                          placeholder="Votre nom"
                          className="w-full min-h-11 rounded-xl px-3.5 text-sm outline-none"
                          style={fieldStyle}
                        />
                        {stepErrors.senderName && <p className="mt-1 text-xs text-red-400">{stepErrors.senderName}</p>}
                      </div>
                      <div>
                        <label htmlFor="sender-phone" className="block text-[11px] text-white/60 mb-1">
                          Votre téléphone / WhatsApp
                        </label>
                        <input
                          id="sender-phone"
                          type="tel"
                          value={senderPhone}
                          onChange={(e) => {
                            setSenderPhoneOverride(e.target.value);
                            setStepErrors((p) => ({ ...p, senderPhone: "" }));
                          }}
                          placeholder="+237 6XX XX XX XX"
                          className="w-full min-h-11 rounded-xl px-3.5 text-sm tabular-nums outline-none"
                          style={fieldStyle}
                        />
                        {stepErrors.senderPhone && <p className="mt-1 text-xs text-red-400">{stepErrors.senderPhone}</p>}
                      </div>
                    </div>
                    <PhoneVerifyNotice
                      currentPhone={senderPhone}
                      accountPhone={accountPhone}
                      authenticated={authenticated}
                      syncToProfile={syncProfile}
                      onSyncToProfileChange={setSyncProfile}
                      saving={profileSaving}
                      savedFeedback={profileSavedToast}
                      onSaveNow={() => {
                        if (!senderPhone.trim()) return;
                        void persistContact({
                          name: senderName,
                          email: senderEmail,
                          phone: senderPhone,
                          syncProfile: true,
                        }).then((ok) => {
                          if (ok) {
                            setProfileSavedToast(true);
                            setTimeout(() => setProfileSavedToast(false), 3000);
                          }
                        });
                      }}
                    />
                    <div>
                      <label htmlFor="sender-email" className="block text-[11px] text-white/60 mb-1">
                        Email pour recevoir votre facture PDF (optionnel)
                      </label>
                      <input
                        id="sender-email"
                        type="email"
                        value={senderEmail}
                        onChange={(e) => {
                          setSenderEmailOverride(e.target.value);
                          setStepErrors((p) => ({ ...p, senderEmail: "" }));
                        }}
                        placeholder="exemple@email.com"
                        className="w-full min-h-11 rounded-xl px-3.5 text-sm outline-none"
                        style={fieldStyle}
                      />
                      {stepErrors.senderEmail && <p className="mt-1 text-xs text-red-400">{stepErrors.senderEmail}</p>}
                    </div>
                  </div>

                  {/* Preuve de paiement optionnelle */}
                  <div className="rounded-2xl bg-[#0A0A0A] border border-white/10 p-4">
                    <PaymentProofField
                      fileName={proofFile?.name ?? ""}
                      error=""
                      onFile={setProofFile}
                    />
                  </div>

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      disabled={submitting}
                      className="min-h-13 rounded-2xl border border-[#C59A4A]/35 bg-[#0A0A0A] px-5 py-4 text-sm font-bold text-white/85 inline-flex items-center justify-center gap-2 hover:border-[#C59A4A] disabled:opacity-50"
                    >
                      <ArrowLeft size={16} /> Retour
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="flex-1 min-h-13 rounded-2xl bg-[#C59A4A] px-6 py-4 text-base font-extrabold text-black inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {submitting ? "Enregistrement en cours..." : "Confirmer l'envoi"}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </section>

        {/* Tiroir Tarifs transparents */}
        <section className="rounded-2xl overflow-hidden bg-[#111111] border border-[#C59A4A]/30 mb-4">
          <button
            type="button"
            onClick={() => setRatesOpen((v) => !v)}
            aria-expanded={ratesOpen}
            className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C59A4A]/15 text-[#C59A4A]">
                {ratesOpen ? <FolderOpen size={16} /> : <Folder size={16} />}
              </span>
              <h2 className={`${playfair.className} text-base sm:text-lg font-bold text-white`}>
                Nos tarifs de transfert (par tranche)
              </h2>
            </div>
            <ChevronDown
              size={18}
              className="shrink-0 text-[#C59A4A] transition-transform duration-200"
              style={{ transform: ratesOpen ? "rotate(180deg)" : "rotate(0deg)" }}
            />
          </button>
          {ratesOpen && (
            <div className="px-6 pb-5 pt-3 border-t border-[#C59A4A]/20 grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-white/80 tabular-nums">
              <p>5 000 – 25 000 FCFA : <strong className="text-[#C59A4A]">2 500 FCFA</strong></p>
              <p>25 001 – 50 000 FCFA : <strong className="text-[#C59A4A]">3 500 FCFA</strong></p>
              <p>50 001 – 100 000 FCFA : <strong className="text-[#C59A4A]">5 000 FCFA</strong></p>
              <p>100 001 – 200 000 FCFA : <strong className="text-[#C59A4A]">8 000 FCFA</strong></p>
              <p>200 001 – 300 000 FCFA : <strong className="text-[#C59A4A]">10 000 FCFA</strong></p>
              <p>300 001 – 500 000 FCFA : <strong className="text-[#C59A4A]">3 %</strong></p>
              <p>500 001 – 1 000 000 FCFA : <strong className="text-[#C59A4A]">2,8 %</strong></p>
              <p>Plus de 1 000 000 FCFA : <strong className="text-[#C59A4A]">Tarif personnalisé</strong></p>
            </div>
          )}
        </section>

        {/* Tiroir Comment ça marche */}
        <section className="rounded-2xl overflow-hidden bg-[#111111] border border-[#C59A4A]/30 mb-4">
          <button
            type="button"
            onClick={() => setGuideOpen((v) => !v)}
            aria-expanded={guideOpen}
            className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C59A4A]/15 text-[#C59A4A]">
                {guideOpen ? <FolderOpen size={16} /> : <Folder size={16} />}
              </span>
              <h2 className={`${playfair.className} text-base sm:text-lg font-bold text-white`}>
                Comment fonctionne un transfert ?
              </h2>
            </div>
            <ChevronDown
              size={18}
              className="shrink-0 text-[#C59A4A] transition-transform duration-200"
              style={{ transform: guideOpen ? "rotate(180deg)" : "rotate(0deg)" }}
            />
          </button>
          {guideOpen && (
            <div className="px-6 pb-5 pt-3 border-t border-[#C59A4A]/20">
              <ol className="list-decimal list-inside text-sm text-white/80 space-y-2">
                <li>Indiquez le pays, l&apos;opérateur (MTN, Orange, Wave…) et le nom du bénéficiaire.</li>
                <li>Saisissez le montant souhaité : les frais s&apos;affichent instantanément en or.</li>
                <li>Réglez via MTN MoMo, Orange Money ou Crypto et confirmez : nous créditons le bénéficiaire rapidement.</li>
              </ol>
            </div>
          )}
        </section>

        {/* Tiroir FAQ */}
        <section className="rounded-2xl overflow-hidden bg-[#111111] border border-[#C59A4A]/30 mb-6">
          <button
            type="button"
            onClick={() => setFaqOpen((v) => !v)}
            aria-expanded={faqOpen}
            className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C59A4A]/15 text-[#C59A4A]">
                {faqOpen ? <FolderOpen size={16} /> : <Folder size={16} />}
              </span>
              <h2 className={`${playfair.className} text-base sm:text-lg font-bold text-white`}>
                Questions fréquentes ({faq.length} questions)
              </h2>
            </div>
            <ChevronDown
              size={18}
              className="shrink-0 text-[#C59A4A] transition-transform duration-200"
              style={{ transform: faqOpen ? "rotate(180deg)" : "rotate(0deg)" }}
            />
          </button>
          {faqOpen && (
            <div className="px-6 pb-5 pt-3 border-t border-[#C59A4A]/20 space-y-3 text-sm">
              {faq.map((q, i: number) => (
                <div key={i}>
                  <p className="font-bold text-white">{q.question}</p>
                  <p className="text-white/70 mt-0.5">{q.answer}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <RelatedServices current="transfert" />
      </div>
    </div>
  );
}
