"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useState, Suspense, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { CONTACT, IMAGES, ORANGE_MONEY_COMMERCE, MTN_MONEY, collectionFee, collectionFeeLabel, isAltPay, manualProofRequired } from "@/lib/services";
import PaymentProofField, { PROOF_REQUIRED_MESSAGE, proofHelpWhatsApp, uploadPaymentProof } from "@/components/PaymentProofField";
import GoogleReviewsOptIn from "@/components/GoogleReviewsOptIn";
import GoogleReviewPrompt from "@/components/GoogleReviewPrompt";
import { useLanguage } from "@/contexts/LanguageContext";
import { makeId } from "@/lib/uid";
import { composePhone, phoneFieldError } from "@/lib/cmPhone";
import PhoneFields from "@/components/PhoneFields";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import { useAccountContact } from "@/lib/useAccountContact";
import IwopayDebitForm from "@/components/IwopayDebitForm";
import PayInstruction from "@/components/PayInstruction";
import { trackGa } from "@/lib/ga";
import OrderSuccessModal from "@/components/checkout/OrderSuccessModal";

const PRODUCT_IMAGE: Record<string, string> = {
  psn:          IMAGES.psn,
  itunes:       IMAGES.itunes,
  robux:        IMAGES.robux,
  roblox:       IMAGES.roblox,
  steam:        IMAGES.steam,
  nintendo:     IMAGES.nintendo,
  google:       IMAGES.google,
  razer:        IMAGES.razer,
  crypto:       IMAGES.crypto,
  usdt:         IMAGES.crypto,
  btc:          IMAGES.crypto,
  paypal:       IMAGES.paypal,
  "paypal-sell": IMAGES.paypal2,
  coupons:      IMAGES.coupons,
  pcs:          IMAGES.pcs,
  transcash:    IMAGES.transcash,
  uba:          IMAGES.uba,
  factures:     IMAGES.factures,
};

const OPERATORS = [
  {
    id:           "orange" as const,
    label:        "Orange Money",
    color:        "#FF6600",
    merchant:     ORANGE_MONEY_COMMERCE.merchantCode,
    merchantName: ORANGE_MONEY_COMMERCE.merchantName,
    type:         "Scan & Pay / Max it",
    ussdFn:       () => ORANGE_MONEY_COMMERCE.ussd,
    image:        IMAGES.orange,
    available:    true,
  },
  {
    id:           "mtn" as const,
    label:        "MTN MoMo",
    color:        "#FFC107",
    merchant:     MTN_MONEY.phoneDisplay,
    merchantName: MTN_MONEY.accountName,
    type:         "Dépôt",
    ussdFn:       (amount: number) => `Déposez ${amount.toLocaleString("fr-FR")} FCFA au ${MTN_MONEY.phoneDisplay}`,
    image:        IMAGES.mtn,
    available:    true,
  },
  {
    id:           "iwopay" as const,
    label:        "Iwopay",
    color:        "#0EA5E9",
    merchant:     "Demande sur votre numéro",
    merchantName: "CHREOL EMPIRE",
    type:         "Encaissement",
    ussdFn:       () => "Validez la demande reçue sur votre téléphone",
    image:        "",
    available:    true,
  },
  {
    id:           "gimac" as const,
    label:        "Gimac",
    color:        "#006B3D",
    merchant:     MTN_MONEY.phoneDisplay,
    merchantName: MTN_MONEY.accountName,
    type:         "Transfert CEMAC",
    ussdFn:       (amount: number) => `Transfert GIMAC ${amount.toLocaleString("fr-FR")} FCFA`,
    image:        IMAGES.gimac,
    available:    true,
  },
  {
    id:           "paypal" as const,
    label:        "PayPal",
    color:        "#003087",
    merchant:     CONTACT.paypalEmail,
    merchantName: "Proches et Familles",
    type:         "Proches et Familles",
    ussdFn:       () => CONTACT.paypalEmail,
    image:        IMAGES.paypal,
    available:    true,
  },
  {
    id:           "crypto" as const,
    label:        "Crypto",
    color:        "#26A17B",
    merchant:     "Wallet boutique",
    merchantName: "CHREOL EMPIRE",
    type:         "Wallet",
    ussdFn:       () => "Adresse selon l'actif",
    image:        IMAGES.crypto,
    available:    true,
  },
];

function CheckoutInner() {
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
  const params = useSearchParams();
  const router = useRouter();
  const { t } = useLanguage();

  const label    = params.get("label")  ?? "Commande Chreol Empire";
  const amountRaw = params.get("amount") ?? "0";
  const product  = params.get("product") ?? "";
  const service  = params.get("service") ?? product;
  const amount   = parseInt(amountRaw, 10);

  const [step, setStep]             = useState<"choose" | "ussd">("choose");
  const [selectedOp, setSelectedOp] = useState<"orange" | "mtn" | "iwopay" | "gimac" | "paypal" | "crypto" | null>(null);
  const [payLine, setPayLine] = useState("");
  const [emailInput, setEmailInput]           = useState<string | null>(null);
  const [emailError, setEmailError] = useState(false);
  const [dialInput, setDialInput]             = useState<string | null>(null);
  const [localPhoneInput, setLocalPhoneInput] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [orderId]                   = useState(() => makeId("CE"));
  const [procedureOpen, setProcedureOpen] = useState(false);
  const [proofFile, setProofFile]   = useState<File | null>(null);
  const [proofError, setProofError] = useState("");
  const [proofBusy, setProofBusy]   = useState(false);
  const [successModalOpen, setSuccessModalOpen] = useState(false);
  const opConfig = OPERATORS.find(o => o.id === selectedOp);
  const notifiedRef = useRef(false);

  const email = emailInput ?? accountEmail;
  const dial = dialInput ?? accountDial;
  const localPhone = localPhoneInput ?? accountLocalPhone;
  const currentComposedPhone = composePhone(dial, localPhone) ?? "";
  const setEmail = (val: string) => setEmailInput(val);
  const setDial = (val: string) => setDialInput(val);
  const setLocalPhone = (val: string) => setLocalPhoneInput(val);

  useEffect(() => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    trackGa("begin_checkout", {
      currency: "XAF",
      value: amount,
      items: [{ item_id: product || service, item_name: label, price: amount, quantity: 1 }],
    });
  }, [amount, label, product, service]);

  function buildWAMsg() {
    const op = opConfig?.label ?? "Mobile Money";
    return encodeURIComponent(
      `Bonjour, je souhaite commander : ${label} — ${amount.toLocaleString("fr-FR")} FCFA\nPaiement via ${op}${payLine ? `\n${payLine}` : ""}`,
    );
  }

  function sendNotification(opLabel: string, amount: number, fee: number, clientPhone: string) {
    const due = amount + fee;
    const normalizedEmail = email.toLowerCase().trim();
    void persistContact({
      name: accountName || normalizedEmail.split("@")[0],
      email: normalizedEmail,
      phone: clientPhone,
      syncProfile,
    });
    fetch("/api/notify-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: orderId,
        userId: sessionUserId,
        clientName: accountName || normalizedEmail.split("@")[0],
        clientEmail: normalizedEmail,
        clientPhone,
        paymentMethod: opLabel,
        items: [{ name: label, qty: 1, price: amount, amount: `${amount.toLocaleString("fr-FR")} FCFA${fee > 0 ? ` (dont ${fee.toLocaleString("fr-FR")} FCFA de frais)` : ""}` }],
        total: due,
        commission: fee > 0 ? fee : undefined,
        commissionLabel: fee > 0 ? collectionFeeLabel(selectedOp ?? "") : undefined,
        sourceUrl: window.location.href,
      }),
    }).catch(() => {});
  }

  async function submitManualPayment() {
    if (!opConfig || !manualProofRequired(opConfig.id)) {
      window.open(`https://wa.me/${CONTACT.whatsapp}?text=${buildWAMsg()}`, "_blank", "noopener,noreferrer");
      setProcedureOpen(false);
      setSuccessModalOpen(true);
      return;
    }
    if (!proofFile) {
      window.open(`https://wa.me/${CONTACT.whatsapp}?text=${buildWAMsg()}`, "_blank", "noopener,noreferrer");
      setProcedureOpen(false);
      setSuccessModalOpen(true);
      return;
    }
    setProofBusy(true);
    setProofError("");
    try {
      await uploadPaymentProof(orderId, proofFile);
      window.open(`https://wa.me/${CONTACT.whatsapp}?text=${buildWAMsg()}`, "_blank", "noopener,noreferrer");
      setProcedureOpen(false);
      setSuccessModalOpen(true);
    } catch (error) {
      setProofError(error instanceof Error ? error.message : PROOF_REQUIRED_MESSAGE);
    }
    setProofBusy(false);
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-8">
      {/* Back */}
      <button
        onClick={() => router.back()}
        className="flex items-center gap-2 text-sm mb-6 transition-opacity hover:opacity-70"
        style={{ color: "var(--text-secondary)" }}
      >
        ← Retour
      </button>

      {/* Product recap */}
      <div
        className="rounded-2xl p-5 mb-6 flex items-center gap-4"
        style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-strong)" }}
      >
        {PRODUCT_IMAGE[service] && (
          <div className="shrink-0 w-16 h-16 rounded-xl overflow-hidden relative">
            <Image src={PRODUCT_IMAGE[service]} alt={label} fill style={{ objectFit: "cover" }} unoptimized />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider mb-0.5" style={{ color: "var(--text-muted)" }}>{t("co.your_order")}</p>
          <p className="text-sm font-black text-white truncate mb-0.5">{label}</p>
          <p className="text-2xl font-black" style={{ color: "var(--gold)" }}>
            {amount.toLocaleString("fr-FR")} <span className="text-sm font-bold">FCFA</span>
          </p>
        </div>
      </div>

      {/* ── Étape 1 : choisir opérateur ── */}
      {step === "choose" && (
        <div>
          <h1 className="text-xl font-black text-white mb-2">{t("co.title")}</h1>
          <p className="text-sm mb-6" style={{ color: "var(--text-secondary)" }}>
            {t("co.subtitle")}
          </p>
          {/* Email requis pour Google Avis */}
          <div className="mb-5">
            <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-secondary)" }}>
              {t("co.email")} <span style={{ color: "#EF4444" }}>*</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setEmailError(false); }}
              placeholder={t("f.email.ph")}
              className="w-full rounded-xl px-4 py-2.5 text-sm outline-none transition-all"
              style={{
                background: "var(--bg-elevated)",
                border: `1px solid ${emailError ? "#EF4444" : "var(--border)"}`,
                color: "var(--text-primary)",
              }}
            />
            {emailError && (
              <p className="text-xs mt-1.5" style={{ color: "#EF4444" }}>
                {t("co.email_err")}
              </p>
            )}
            <p className="text-[11px] mt-1.5" style={{ color: "var(--text-muted)" }}>
              {t("co.email_note")}
            </p>
          </div>

          <div className="mb-5">
            <PhoneFields
              variant="checkout"
              dial={dial}
              local={localPhone}
              error={phoneError}
              onDial={value => { setDial(value); setPhoneError(""); }}
              onLocal={value => { setLocalPhone(value); setPhoneError(""); }}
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
          </div>

          <div className="grid grid-cols-2 gap-4">
            {OPERATORS.map(op => (
              <button
                key={op.id}
                disabled={!op.available}
                onClick={() => {
                  if (!op.available) return;
                  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    setEmailError(true);
                    return;
                  }
                  const clientPhone = composePhone(dial, localPhone);
                  if (!clientPhone) {
                    setPhoneError(phoneFieldError(dial));
                    return;
                  }
                  const fee = collectionFee(amount, op.id);
                  setSelectedOp(op.id);
                  setStep("ussd");
                  setProcedureOpen(true);
                  setProofFile(null);
                  setProofError("");
                  if (!notifiedRef.current) {
                    notifiedRef.current = true;
                    sendNotification(op.label, amount, fee, clientPhone);
                    trackGa("purchase", {
                      transaction_id: orderId,
                      currency: "XAF",
                      value: amount + fee,
                      items: [{ item_id: product || service, item_name: label, price: amount, quantity: 1 }],
                    });
                  }
                }}
                className="p-5 rounded-2xl flex flex-col items-center gap-3 transition-all hover:scale-[1.02] active:scale-[0.97] disabled:cursor-not-allowed disabled:hover:scale-100"
                style={{ background: "var(--bg-elevated)", border: `2px solid ${op.color}55`, opacity: op.available ? 1 : 0.55 }}
              >
                <div className="relative w-14 h-14 rounded-xl overflow-hidden flex items-center justify-center font-black text-white" style={{ background: op.image ? undefined : op.color }}>
                  {op.image ? <Image src={op.image} alt={op.label} fill style={{ objectFit: "cover" }} unoptimized /> : "💨"}
                </div>
                <div className="text-center">
                  <p className="text-sm font-black" style={{ color: op.color }}>{op.label}</p>
                  <p className="text-[11px] mt-0.5 font-black" style={{ color: op.available ? "#22C55E" : "var(--text-muted)" }}>
                    {op.available ? "Disponible" : "Indisponible"}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* ── Moyens de paiement acceptés ── */}
          <div className="rounded-2xl p-4 mt-6" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <p className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: "var(--text-muted)" }}>
              💳 Moyens de paiement acceptés
            </p>
            <div className="flex flex-col gap-2">
              {[
                { e: "🟠", l: "Orange Money", s: "Disponible · commission 1 %" },
                { e: "📱", l: "MTN MoMo", s: "Disponible · frais retrait 1,5 %" },
                { e: "💨", l: "Iwopay", s: "Disponible · OM et MoMo Cameroun" },
                { e: "🌍", l: "Gimac", s: "Disponible · transfert CEMAC" },
                { e: "🅿️", l: "PayPal", s: "Disponible · Proches et Familles" },
                { e: "₿", l: "Crypto", s: "Disponible · wallets boutique" },
                { e: "💙", l: "Express Union", s: "Visible · indisponible" },
                { e: "💜", l: "Yoomee Money", s: "Visible · indisponible" },
                { e: "🏦", l: "Virements bancaires", s: "Sur demande" },
                { e: "💵", l: "Espèces", s: "Boutique Deido" },
              ].map(m => (
                <div key={m.l} className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                  <span className="flex items-center gap-2"><span>{m.e}</span><span className="font-bold text-white">{m.l}</span></span>
                  <span className="text-[10px] font-bold" style={{ color: m.s.startsWith("Disponible") ? "#22C55E" : "var(--text-muted)" }}>{m.s}</span>
                </div>
              ))}
            </div>
            <Link href="/paiement" className="inline-block mt-3 text-xs font-bold transition-opacity hover:opacity-70" style={{ color: "var(--gold)" }}>
              Voir les instructions et modes de paiement détaillés →
            </Link>
          </div>

          <div className="mt-6 text-center">
            <p className="text-xs mb-2" style={{ color: "var(--text-muted)" }}>{t("co.prefer_agent")}</p>
            <a
              href={`https://wa.me/${CONTACT.whatsapp}?text=${buildWAMsg()}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm font-bold transition-opacity hover:opacity-75"
              style={{ color: "#25D366" }}
            >
              <Image src={IMAGES.whatsapp} alt="" width={16} height={16} unoptimized />
              {t("co.order_wa")}
            </a>
          </div>
        </div>
      )}

      {/* ── Étape 2 : instructions USSD ── */}
      {step === "ussd" && !procedureOpen && (
        <button type="button" onClick={() => setProcedureOpen(true)} className="mb-4 w-full min-h-11 rounded-full text-sm font-black text-black" style={{ background: "var(--gold)" }}>
          Voir la procédure de paiement
        </button>
      )}
      {step === "ussd" && opConfig && procedureOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 sm:items-center" style={{ background: "rgba(0,0,0,0.78)" }} onClick={() => setProcedureOpen(false)}>
        <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl p-6" style={{ background: "var(--bg-elevated)" }} onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => setProcedureOpen(false)} className="mb-3 ml-auto flex h-8 w-8 items-center justify-center rounded-full text-sm font-black" style={{ background: "#161616", color: "var(--text-muted)" }} aria-label="Fermer">✕</button>
          <div className="flex items-center gap-3 mb-5">
            <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 flex items-center justify-center font-black text-white" style={{ background: opConfig.image ? undefined : opConfig.color }}>
              {opConfig.image ? <Image src={opConfig.image} alt={opConfig.label} fill style={{ objectFit: "cover" }} unoptimized /> : "💨"}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
                💳 Instructions de Paiement
              </p>
              <p className="text-base font-black" style={{ color: opConfig.color }}>
                {opConfig.label} — {opConfig.type}
              </p>
            </div>
          </div>

          {opConfig.id === "iwopay" ? (
            <IwopayDebitForm amount={amount + collectionFee(amount, opConfig.id)} motif={label} />
          ) : isAltPay(opConfig.id) ? (
            <>
              <PayInstruction kind={opConfig.id} fcfa={amount} direction="in" onLine={setPayLine} />
              <PaymentProofField fileName={proofFile?.name ?? ""} error={proofError} onFile={(file) => { setProofFile(file); setProofError(""); }} />
              <button type="button" onClick={submitManualPayment} disabled={proofBusy} className="flex items-center justify-center gap-2 w-full py-4 rounded-full font-black text-white text-base my-3 disabled:opacity-50" style={{ background: "#25D366" }}>
                <Image src={IMAGES.whatsapp} alt="" width={22} height={22} unoptimized />
                {t("co.paid_contact")}
              </button>
            </>
          ) : (
          <>
          <div className="flex flex-col gap-4 mb-6">
            {/* 1 */}
            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0" style={{ background: opConfig.color, color: "#000" }}>1</span>
              <div>
                <p className="text-sm font-bold text-white">{t("co.merchant_code")}</p>
                <p className="text-lg font-black tabular-nums mt-1" style={{ color: opConfig.color }}>{opConfig.merchant}</p>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>{t("co.name_label")} : {opConfig.merchantName}</p>
              </div>
            </div>

            {/* 2 */}
            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0" style={{ background: opConfig.color, color: "#000" }}>2</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-white mb-2">{t("co.dial_direct")}</p>
                <div
                  className="rounded-xl px-4 py-3 font-mono text-base font-black break-all"
                  style={{ background: "#0A0A0A", color: opConfig.color, border: `1px solid ${opConfig.color}44` }}
                >
                  {opConfig.ussdFn(amount + collectionFee(amount, opConfig.id))}
                </div>
              </div>
            </div>

            {/* 3 */}
            <div className="flex items-start gap-3">
              <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0" style={{ background: opConfig.color, color: "#000" }}>3</span>
              <div>
                <p className="text-sm font-bold text-white">{t("co.amount_due")}</p>
                <p className="text-3xl font-black tabular-nums mt-1" style={{ color: opConfig.color }}>
                  {(amount + collectionFee(amount, opConfig.id)).toLocaleString("fr-FR")} FCFA
                </p>
                {collectionFee(amount, opConfig.id) > 0 && (
                  <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                    Dont {collectionFeeLabel(opConfig.id)} : {collectionFee(amount, opConfig.id).toLocaleString("fr-FR")} FCFA
                  </p>
                )}
              </div>
            </div>

            {/* Alerte */}
            <div className="rounded-xl p-4 text-sm" style={{ background: "rgba(201,168,76,0.1)", border: "1px solid rgba(201,168,76,0.3)", color: "var(--text-secondary)" }}>
              ℹ️ Capture optionnelle : joignez votre preuve ci-dessous ou envoyez-la directement sur WhatsApp.
            </div>
          </div>

          {/* Bouton WA */}
          <PaymentProofField fileName={proofFile?.name ?? ""} error={proofError} onFile={(file) => { setProofFile(file); setProofError(""); }} />
          <button type="button" onClick={submitManualPayment} disabled={proofBusy} className="flex items-center justify-center gap-2 w-full py-4 rounded-full font-black text-white text-base mb-3 disabled:opacity-50" style={{ background: "#25D366" }}>
            <Image src={IMAGES.whatsapp} alt="" width={22} height={22} unoptimized />
            {t("co.paid_contact")}
          </button>
          </>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => setStep("choose")}
              className="flex-1 py-3 rounded-full text-sm font-bold transition-opacity hover:opacity-70"
              style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
            >
              {t("co.change_op")}
            </button>
            <button
              onClick={() => {
                if (opConfig && manualProofRequired(opConfig.id)) window.open(proofHelpWhatsApp(orderId), "_blank", "noopener,noreferrer");
                else router.back();
              }}
              className="flex-1 py-3 rounded-full text-sm font-bold transition-opacity hover:opacity-70"
              style={{ color: "#EF4444", background: "#EF444415" }}
            >
              {t("co.cancel")}
            </button>
          </div>
        </div>
        </div>
      )}

      {/* Google Customer Reviews opt-in — se déclenche à l'étape paiement */}
      {step === "ussd" && (
        <GoogleReviewsOptIn
          orderId={orderId}
          email={email}
          deliveryCountry="CM"
        />
      )}
      {step === "ussd" && <div className="mt-6"><GoogleReviewPrompt productName={label} compact /></div>}

      {/* Trust */}
      <div className="mt-8 pt-6 flex flex-wrap items-center justify-center gap-4" style={{ borderTop: "1px solid var(--border)" }}>
        {[t("co.proof_done"), t("co.proof_delivery"), t("co.proof_codes")].map(b => (
          <span key={b} className="text-xs" style={{ color: "var(--text-muted)" }}>{b}</span>
        ))}
      </div>

      <OrderSuccessModal
        open={successModalOpen}
        orderId={orderId}
        onClose={() => setSuccessModalOpen(false)}
      />
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin mx-auto"
          style={{ borderColor: "var(--gold)", borderTopColor: "transparent" }} />
      </div>
    }>
      <CheckoutInner />
    </Suspense>
  );
}
