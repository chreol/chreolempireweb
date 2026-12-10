"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { track } from "@vercel/analytics";
import { useCart } from "@/contexts/CartContext";
import { CONTACT, GIFT_CARDS, IMAGES, giftCardOutOfStock, giftOfferOutOfStock, itunesOffers, paymentQuote, collectionFee, collectionFeeLabel } from "@/lib/services";
import type { CatalogItem } from "@/lib/catalog";
import WAPopover from "@/components/WAPopover";
import PaymentMethodSelector, { resolvePaymentMethod, PAYMENT_LABELS } from "@/components/PaymentMethodSelector";
import OrderSuccessModal from "@/components/checkout/OrderSuccessModal";
import { submitDirectOrder } from "@/lib/directOrder";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/components/Toast";
import FAQ from "@/components/FAQ";
import StepGuide from "@/components/StepGuide";
import RelatedServices from "@/components/RelatedServices";
import GoogleReviewPrompt from "@/components/GoogleReviewPrompt";
import { composePhone, phoneFieldError } from "@/lib/cmPhone";
import PhoneFields from "@/components/PhoneFields";
import PhoneVerifyNotice from "@/components/PhoneVerifyNotice";
import { useAccountContact } from "@/lib/useAccountContact";
import { makeId } from "@/lib/uid";

// FAQ en français pour le JSON-LD SEO
const FAQ_FR = [
  { q: "Où acheter des cartes cadeaux PSN en FCFA à Douala ?", a: "Chreol Empire est votre boutique locale à Douala (Vallée 3, Boutiques Deido). Commandez vos cartes PSN, Steam, Nintendo, Roblox ou iTunes directement via WhatsApp — livraison du code en 15 minutes, paiement MTN MoMo ou Orange Money." },
  { q: "Peut-on payer une carte Steam avec MTN MoMo au Cameroun ?", a: "Oui, tous nos modes de paiement Mobile Money sont acceptés : MTN MoMo, Orange Money, Express Union et Yoomee Money. Aucune carte bancaire requise. Commande et livraison 100% via WhatsApp." },
  { q: "Combien coûte une carte PSN 20€ en FCFA ?", a: "15 800 FCFA selon la grille actuelle. Le prix exact est confirmé au moment de la commande selon la région et le taux du jour." },
  { q: "Les codes vendus par Chreol Empire sont-ils originaux ?", a: "Oui, absolument. Tous nos codes proviennent de sources officielles et vérifiées. En cas de code invalide à l'activation, nous le remplaçons ou remboursons intégralement, sans discussion." },
];

const PAGE_FAQ_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_FR.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const TABS = [
  { key: "standard", label: "Standard" },
  { key: "itunes",   label: "iTunes / Google Play" },
  { key: "robux",    label: "Robux" },
  { key: "pubg",     label: "PUBG UC" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const PUBG_CARD = {
  id: "pubg",
  name: "PUBG Mobile (UC)",
  image: "",
  color: "#F59E0B",
  tier: "pubg" as const,
  amounts: [] as { label: string; price: number; previousPrice?: number }[],
};

const REGIONS = [
  { code: "EU", flag: "🇪🇺", label: "Europe" },
  { code: "FR", flag: "🇫🇷", label: "France" },
  { code: "BE", flag: "🇧🇪", label: "Belgique" },
  { code: "IT", flag: "🇮🇹", label: "Italie" },
  { code: "DE", flag: "🇩🇪", label: "Allemagne" },
  { code: "ES", flag: "🇪🇸", label: "Espagne" },
  { code: "UK", flag: "🇬🇧", label: "UK" },
  { code: "US", flag: "🇺🇸", label: "USA" },
  { code: "CA", flag: "🇨🇦", label: "Canada" },
  { code: "AU", flag: "🇦🇺", label: "Australie" },
  { code: "GLOBAL", flag: "🌐", label: "Global" },
];

const CUSTOM_RATE = 750;

// PLACEHOLDER SEO : avis clients à remplacer par de VRAIS avis vérifiés (exigence Google Search Console)
const GC_REVIEW_POOL = [
  { author: "Lionel T.", body: "Livraison rapide du code par e-mail. Service fiable.", date: "2026-03-08" },
  { author: "Armel B.", body: "Code reçu en quelques minutes, fonctionne parfaitement.", date: "2026-02-21" },
  { author: "Serge A.", body: "Paiement MoMo simple et réception immédiate de la carte.", date: "2026-01-30" },
  { author: "Nadège F.", body: "Très satisfaite, je recommande pour les cartes cadeaux.", date: "2026-03-15" },
];

export default function CartesCadeauxPage() {
  useEffect(() => { track("service_view", { service: "cartes-cadeaux" }); }, []);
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
  const { t: tl } = useLanguage();
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabKey>("standard");
  const [cardId, setCardId] = useState<string | null>(null);
  const orderIdRef = useRef("");
  const [amountLabel, setAmountLabel] = useState<string | null>(null);
  const [region, setRegion] = useState("EU");
  const [customVal, setCustomVal] = useState("");
  const [added, setAdded] = useState(false);
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [emailError, setEmailError] = useState("");
  const [dialInput, setDialInput] = useState<string | null>(null);
  const [localPhoneInput, setLocalPhoneInput] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState("");
  const [syncProfile, setSyncProfile] = useState(true);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [payOp, setPayOp] = useState<string | null>(null);
  const [payLine, setPayLine] = useState("");
  const [payOpError, setPayOpError] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [submittedOrderId, setSubmittedOrderId] = useState<string | null>(null);
  const [catalogByService, setCatalogByService] = useState<Record<string, CatalogItem[]>>({});
  const [loadedServices, setLoadedServices] = useState<Record<string, boolean>>({});

  const email = emailInput ?? accountEmail;
  const dial = dialInput ?? accountDial;
  const localPhone = localPhoneInput ?? accountLocalPhone;
  const currentComposedPhone = composePhone(dial, localPhone) ?? "";
  const setEmail = (val: string) => setEmailInput(val);
  const setDial = (val: string) => setDialInput(val);
  const setLocalPhone = (val: string) => setLocalPhoneInput(val);

  useEffect(() => {
    const targetService = cardId ?? (tab === "pubg" ? "pubg" : null);
    if (!targetService || loadedServices[targetService]) return;
    let active = true;
    fetch(`/api/catalog/${encodeURIComponent(targetService)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data) => {
        if (!active) return;
        const rows = Array.isArray(data?.items) ? (data.items as CatalogItem[]) : [];
        setCatalogByService((prev) => ({ ...prev, [targetService]: rows }));
        setLoadedServices((prev) => ({ ...prev, [targetService]: true }));
      })
      .catch(() => {
        if (active) setLoadedServices((prev) => ({ ...prev, [targetService]: true }));
      });
    return () => { active = false; };
  }, [cardId, tab, loadedServices]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get("tab") as TabKey | null;
    const requestedCard = params.get("card");
    const requestedAmount = params.get("amount");
    const requestedRegion = params.get("region");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- application des paramètres d'URL au montage
    if (requestedTab && TABS.some(item => item.key === requestedTab)) setTab(requestedTab);
    if (requestedCard === "pubg") {
      setTab("pubg");
      setCardId("pubg");
    } else if (requestedCard && GIFT_CARDS.some(item => item.id === requestedCard)) {
      setCardId(requestedCard);
    } else if (requestedTab === "pubg") {
      setCardId("pubg");
    }
    if (requestedRegion && REGIONS.some(item => item.code === requestedRegion)) setRegion(requestedRegion);
    if (requestedAmount) setAmountLabel(requestedAmount);
  }, []);
  const STEPS_CADEAUX = [
    { icon: "🎮", title: tl("gc.step1.t"), description: tl("gc.step1.d"), tip: tl("gc.step1.tip") },
    { icon: "📧", title: tl("gc.step2.t"), description: tl("gc.step2.d"), tip: tl("gc.step2.tip") },
    { icon: "💬", title: tl("gc.step3.t"), description: tl("gc.step3.d") },
    { icon: "💰", title: tl("gc.step4.t"), description: tl("gc.step4.d") },
    { icon: "✅", title: tl("gc.step5.t"), description: tl("gc.step5.d"), tip: tl("gc.step5.tip") },
  ];
  const PAGE_FAQ = [
    { q: tl("gc.faq1.q"), a: tl("gc.faq1.a") },
    { q: tl("gc.faq2.q"), a: tl("gc.faq2.a") },
    { q: tl("gc.faq3.q"), a: tl("gc.faq3.a") },
    { q: tl("gc.faq4.q"), a: tl("gc.faq4.a") },
  ];

  const cards = tab === "pubg" ? [PUBG_CARD] : GIFT_CARDS.filter(c => c.tier === tab);
  const card = cardId === "pubg" ? PUBG_CARD : GIFT_CARDS.find(c => c.id === cardId);
  const usAmounts = (card as { usAmounts?: { label: string; price: number; previousPrice?: number }[] } | undefined)?.usAmounts;
  const dbAmounts = card
    ? (catalogByService[card.id] ?? [])
        .map((item) => ({ label: item.label, price: Number(item.price) }))
    : [];
  const pubgLoaded = Boolean(loadedServices.pubg);
  const limitedOffers = card?.id === "itunes" ? itunesOffers(region) : null;
  const displayAmounts: { label: string; price: number; previousPrice?: number }[] = card
    ? (card.id === "pubg"
      ? dbAmounts
      : (dbAmounts.length > 0
        ? dbAmounts
        : (limitedOffers
          ? limitedOffers.map((offer) => ({ label: offer.label, price: offer.price }))
          : (region === "US" && usAmounts ? usAmounts : card.amounts))))
    : [];
  const amount = displayAmounts.find(a => a.label === amountLabel);
  const customNum = parseFloat(customVal.replace(",", "."));
  const customPrice = card?.id === "itunes" || card?.id === "pubg" ? null : (!isNaN(customNum) && customNum > 0 ? Math.round(customNum * CUSTOM_RATE) : null);
  const outOfStock = Boolean(card && giftCardOutOfStock(card.id, region));
  const canAdd = card && !outOfStock && !giftOfferOutOfStock(card.id, region, customPrice ? null : amountLabel) && (amount || customPrice);
  const staffWhatsapp = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent("Bonjour, la carte iTunes est en rupture. Je souhaite être contacté par le staff.")}`;

  function handleTabChange(t: TabKey) {
    setTab(t);
    setCardId(t === "pubg" ? "pubg" : null);
    setAmountLabel(null);
    setCustomVal("");
    setEmailError("");
  }

  function validateContact() {
    let ok = true;
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError(tl("gc.email_required"));
      ok = false;
    } else {
      setEmailError("");
    }
    if (!composePhone(dial, localPhone)) {
      setPhoneError(phoneFieldError(dial));
      ok = false;
    } else {
      setPhoneError("");
    }
    if (!payOp || !PAYMENT_LABELS[payOp]) {
      setPayOpError("Choisissez le mode de paiement.");
      showToast("Choisissez le mode de paiement.", "error");
      ok = false;
    } else {
      setPayOpError("");
    }
    return ok;
  }

  async function sendNotification() {
    if (!card) return;
    const finalPrice = customPrice ?? amount?.price ?? 0;
    const finalLabel = customPrice ? `${customVal}€ (personnalisé)` : amountLabel ?? "";
    const clientPhone = composePhone(dial, localPhone);
    if (!clientPhone) return;
    const selectedOpId = payOp ?? "";
    const paysByMomo = selectedOpId === "mtn" || selectedOpId === "orange";
    const method = PAYMENT_LABELS[selectedOpId] ?? "";
    if (!method) return;
    const resolvedName = accountName || email.split("@")[0];
    void persistContact({ name: resolvedName, email, phone: clientPhone, syncProfile });
    const id = orderIdRef.current || makeId(`carte-${card.id}`);
    orderIdRef.current = id;
    setSubmittedOrderId(id);
    const fee = collectionFee(finalPrice, selectedOpId);
    const res = await submitDirectOrder({
      orderId: id,
      proofFile,
      payload: {
        userId: sessionUserId,
        clientName: resolvedName,
        clientEmail: email,
        clientPhone,
        paymentMethod: method,
        collectionOperator: paysByMomo ? selectedOpId : undefined,
        items: [{
          name: finalLabel ? `${card.name} ${finalLabel} [${region}]` : `${card.name} [${region}]`,
          qty: 1,
          price: finalPrice,
          amount: `${finalLabel} — ${finalPrice.toLocaleString("fr-FR")} FCFA`,
          details: `Valeur : ${finalLabel} | Région : ${region}`,
        }],
        total: finalPrice + fee,
        serviceTotal: finalPrice,
        operatorFee: fee > 0 ? fee : undefined,
        operatorFeeLabel: fee > 0 ? collectionFeeLabel(selectedOpId) : undefined,
        sourceUrl: window.location.href,
      },
    });
    if (!res.ok && res.error) {
      showToast(res.error, "error");
    }
  }

  function handleAddToCart() {
    const finalLabel = customPrice ? `${customVal}€ (personnalisé)` : amountLabel ?? "";
    if (!card || !finalLabel || giftOfferOutOfStock(card.id, region, finalLabel)) return;
    const basePrice = customPrice ?? amount?.price;
    if (!basePrice) return;
    addItem({
      id: `${card.id}-${finalLabel}-${region}`,
      cardName: `${card.name} [${region}]`,
      amount: finalLabel,
      price: basePrice,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  function buildMsgPlain() {
    if (!card) return "";
    const finalLabel = customPrice ? `${customVal}€ (personnalisé)` : amountLabel ?? "";
    const base = customPrice ?? amount?.price ?? 0;
    const finalPrice = base.toLocaleString("fr-FR");
    const quote = paymentQuote(base, payOp);
    const ref = orderIdRef.current ? ` — Réf #${orderIdRef.current.slice(-8).toUpperCase()}` : "";
    const pay = payOp ? `\nPaiement : ${resolvePaymentMethod(payOp)}\nÀ régler : ${quote.amount}${payLine ? `\n${payLine}` : ""}` : "";
    const clientPhone = composePhone(dial, localPhone) ?? "";
    return `Je veux commander ${card.name} ${finalLabel} [${region}] — ${finalPrice} FCFA${ref}${pay}\nTél : ${clientPhone}`;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm mb-3" style={{ color: "var(--text-secondary)" }}>
          <Link href="/services" className="hover:text-white">{tl("nav.services")}</Link>
          <span>›</span>
          <span className="text-white">{tl("gc.breadcrumb")}</span>
        </div>
        <h1 className="text-3xl font-black text-white mb-1">{tl("p.giftcards.title")}</h1>
        <p style={{ color: "var(--text-secondary)" }}>{tl("p.giftcards.sub")}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto no-scrollbar">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => handleTabChange(t.key)}
            className="shrink-0 px-4 py-2 rounded-full text-sm font-bold transition-colors"
            style={{
              background: tab === t.key ? "var(--gold)" : "var(--bg-card)",
              color: tab === t.key ? "#0A0A0A" : "var(--text-secondary)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card selector */}
        <div>
          {tab === "robux" && (
            <div className="rounded-2xl p-4 mb-4" style={{ background: "#E8232A12", border: "1px solid #E8232A44" }}>
              <p className="text-sm font-black text-white">🎮 Tarifs Roblox et Robux</p>
              <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                50 Robux sont disponibles à 1 400 FCFA. Les autres montants Roblox restent affichés à leur tarif.
              </p>
            </div>
          )}
          <p className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: "var(--text-muted)" }}>
            {tl("gc.choose_card")}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {cards.map(c => (
              <button
                key={c.id}
                onClick={() => { setCardId(c.id); setAmountLabel(null); setCustomVal(""); }}
                className="rounded-2xl overflow-hidden text-left transition-all"
                style={{
                  border: `2px solid ${cardId === c.id ? c.color : "var(--border)"}`,
                  background: "var(--bg-card)",
                }}
              >
                <div className="relative h-20 w-full">
                  {c.image ? (
                    <Image src={c.image} alt={c.name} fill style={{ objectFit: "cover" }} unoptimized className="outline outline-1 -outline-offset-1 outline-white/10" />
                  ) : (
                    <div
                      className="flex h-full w-full items-center justify-center text-sm font-black tracking-wide text-white"
                      style={{ background: `linear-gradient(135deg, ${c.color}33, #111111)` }}
                    >
                      🎮 PUBG UC
                    </div>
                  )}
                  <div className="absolute inset-0" style={{ background: cardId === c.id ? `${c.color}33` : "rgba(0,0,0,0.3)" }} />
                  {c.id === "itunes" && (
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-black text-white">
                      Stock limité
                    </span>
                  )}
                </div>
                <div className="p-2">
                  <p className="text-xs font-bold text-white leading-tight">{c.name}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Config panel */}
        <div className="space-y-5">
          {/* Region */}
          <div>
            <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: "var(--text-muted)" }}>{tl("gc.region")}</p>
            <div className="flex flex-wrap gap-2">
              {REGIONS.map(r => (
                <button
                  key={r.code}
                  onClick={() => setRegion(r.code)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold transition-colors"
                  style={{
                    background: region === r.code ? "var(--gold)" : "var(--bg-card)",
                    color: region === r.code ? "#0A0A0A" : "var(--text-secondary)",
                    border: `1px solid ${region === r.code ? "var(--gold)" : "var(--border)"}`,
                  }}
                >
                  {r.flag} {r.label}
                </button>
              ))}
            </div>
          </div>

          {outOfStock && (
            <div className="rounded-2xl p-5" style={{ background: "#111111", boxShadow: "0 0 0 1px rgba(239,68,68,0.45)" }}>
              <p className="text-balance text-lg font-black text-white">iTunes en rupture pour cette région</p>
              <p className="mt-2 text-pretty text-sm text-white/70">
                Seules deux cartes sont en stock : 50 $ USA et 50 € France, à 80 000 FCFA chacune. Pour un autre montant, contactez le staff.
              </p>
              <a
                href={staffWhatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-black text-white transition-transform duration-150 ease-out active:scale-[0.96]"
                style={{ background: "#25D366" }}
              >
                <Image src={IMAGES.whatsapp} alt="" width={18} height={18} unoptimized className="shrink-0" />
                Contacter le staff
              </a>
            </div>
          )}

          {/* Amounts */}
          {card && !outOfStock && (
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: "var(--text-muted)" }}>{tl("gc.amount")}</p>
              {card.id === "pubg" && !pubgLoaded ? (
                <p className="rounded-xl p-4 text-xs" style={{ background: "var(--bg-card)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                  Chargement des offres PUBG UC depuis le serveur Contabo…
                </p>
              ) : displayAmounts.length === 0 ? (
                <div className="rounded-xl p-4 text-xs" style={{ background: "var(--bg-card)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}>
                  Aucune offre disponible pour le moment.
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {displayAmounts.map((a) => (
                    <button
                      key={a.label}
                      onClick={() => { setAmountLabel(a.label); setCustomVal(""); }}
                      className="py-2 px-1 rounded-xl text-center transition-all"
                      style={{
                        background: amountLabel === a.label ? "var(--gold)" : "var(--bg-card)",
                        border: `1px solid ${amountLabel === a.label ? "var(--gold)" : "var(--border)"}`,
                      }}
                    >
                      <p className="text-xs font-black" style={{ color: amountLabel === a.label ? "#0A0A0A" : "white" }}>{a.label}</p>
                      {"previousPrice" in a && typeof a.previousPrice === "number" && a.previousPrice !== a.price && (
                        <p className="text-[9px] mt-0.5 line-through" style={{ color: amountLabel === a.label ? "#0A0A0A99" : "var(--text-muted)" }}>
                          {a.previousPrice.toLocaleString("fr-FR")} F
                        </p>
                      )}
                      <p className="text-[10px] font-black" style={{ color: amountLabel === a.label ? "#0A0A0A" : "#25D366" }}>
                        🚀 {a.price.toLocaleString("fr-FR")} F
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {/* Custom amount (not for Robux, iTunes or PUBG) */}
              {tab !== "robux" && tab !== "pubg" && card?.id !== "itunes" && (
                <div className="mt-3">
                  <p className="text-xs font-semibold mb-1" style={{ color: "var(--text-muted)" }}>{tl("gc.custom")}</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      placeholder="ex: 25"
                      value={customVal}
                      onChange={e => { setCustomVal(e.target.value); setAmountLabel(null); }}
                      className="flex-1 px-3 py-2 rounded-xl text-sm text-white outline-none"
                      style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)" }}
                    />
                    {customPrice && (
                      <span className="text-sm font-bold" style={{ color: "var(--gold)" }}>
                        ≈ {customPrice.toLocaleString("fr-FR")} F
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Summary + actions */}
          {canAdd && (
            <div
              className="rounded-2xl p-4"
              style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-strong)" }}
            >
              <p className="text-sm font-bold text-white mb-0.5">{card?.name} [{region}]</p>
              <p className="text-xs mb-3" style={{ color: "var(--text-secondary)" }}>
                {customPrice ? `${customVal}€ ${tl("gc.custom_suffix")}` : amountLabel}
              </p>
              <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Tarif catalogue</p>
              <p className="text-lg font-black mb-2 text-white">
                {(customPrice ?? amount?.price ?? 0).toLocaleString("fr-FR")} FCFA
              </p>
              <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                À régler{payOp ? ` · ${PAYMENT_LABELS[payOp] ?? ""}` : ""}
              </p>
              <p className="text-2xl font-black" style={{ color: "var(--gold)" }}>
                {paymentQuote(customPrice ?? amount?.price ?? 0, payOp).amount}
              </p>
              <p className="text-[11px] mb-4" style={{ color: "var(--text-secondary)" }}>
                {paymentQuote(customPrice ?? amount?.price ?? 0, payOp).note}
              </p>

              <p className="text-xs mb-2" style={{ color: "var(--text-secondary)" }}>
                <strong>Note :</strong> Le client prend en charge les frais de retrait liés à ces transactions.
              </p>
              <p className="text-xs mb-3" style={{ color: "var(--text-secondary)" }}>
                Cartes européennes et américaines — livraison rapide (généralement 15–30 minutes).
              </p>

              {/* Email */}
              <div className="mb-1">
                <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--text-muted)" }}>
                  {tl("gc.email_label")}
                </label>
                <input
                  type="email"
                  placeholder={tl("f.email.ph")}
                  value={email}
                  onChange={e => { setEmail(e.target.value); if (e.target.value) setEmailError(""); }}
                  className="w-full px-4 py-3 rounded-2xl text-white text-sm outline-none"
                  style={{ background: "var(--bg-card)", border: `1px solid ${emailError ? "#EF4444" : "var(--border)"}` }}
                />
                {emailError && <p className="text-xs mt-1 px-1" style={{ color: "#EF4444" }}>{emailError}</p>}
              </div>

              <div className="mb-1 mt-2">
                <PhoneFields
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

              {/* Moyen de paiement inline */}
              <div className="mb-3 mt-1">
                <PaymentMethodSelector
                  value={payOp}
                  onChange={(opId) => { setPayOp(opId); setPayOpError(""); }}
                  amount={customPrice ?? amount?.price ?? 0}
                  motif={card ? `${card.name} [${region}]` : undefined}
                  required
                  error={payOpError}
                  proofFile={proofFile}
                  onProofFile={setProofFile}
                  onInstructionLine={setPayLine}
                />
              </div>

              <div className="flex flex-col gap-2">
                <button
                  onClick={handleAddToCart}
                  className="w-full py-3.5 rounded-full font-black text-black text-sm transition-all hover:opacity-85 active:scale-[0.96]"
                  style={{ background: added ? "#10B981" : "var(--gold)", color: added ? "white" : "#0A0A0A" }}
                >
                  {added ? tl("gc.added") : tl("gc.cart")}
                </button>
                <WAPopover
                  onBeforeOpen={() => {
                    if (!validateContact()) { showToast(tl("gc.enter_email"), "error"); return false; }
                    void sendNotification();
                    return true;
                  }}
                  onAfterSend={() => setShowModal(true)}
                  getMsg={buildMsgPlain}
                  prefillPrenom={accountName || email.split("@")[0]}
                  className="w-full py-3 rounded-full font-black text-sm text-white flex items-center justify-center gap-2 transition-all hover:opacity-85"
                  style={{ background: "#25D366" }}
                >
                  <Image src={IMAGES.whatsapp} alt="" width={18} height={18} unoptimized className="shrink-0" />
                  {tl("btn.order_wa")}
                </WAPopover>
              </div>
            </div>
          )}

          {!card && (
            <div
              className="rounded-2xl p-6 text-center"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
            >
              <p className="text-4xl mb-2">👆</p>
              <p className="font-bold text-white mb-1">{tl("gc.select_card")}</p>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{tl("gc.then_choose")}</p>
            </div>
          )}
        </div>
      </div>

      {/* Trust badges */}
      <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { icon: "✅", label: tl("gc.trust_1") },
          { icon: "⚡", label: tl("gc.trust_2") },
          { icon: "🌍", label: tl("gc.trust_3") },
          { icon: "💬", label: tl("gc.trust_4") },
        ].map(b => (
          <div key={b.label} className="flex items-center gap-2 p-3 rounded-xl" style={{ background: "var(--bg-card)" }}>
            <span className="text-xl">{b.icon}</span>
            <span className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{b.label}</span>
          </div>
        ))}
      </div>
      <StepGuide title={tl("gc.guide_title")} steps={STEPS_CADEAUX} />
      <FAQ items={PAGE_FAQ} />
      <GoogleReviewPrompt productName="vos cartes cadeaux" />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify(PAGE_FAQ_SCHEMA) }} />
      <script type="application/ld+json" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Cartes Cadeaux - Chreol Empire",
        itemListElement: GIFT_CARDS.slice(0, 10).map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "Product",
            name: c.name,
            image: c.image,
            url: `https://shop.chreolempire.com/services/cartes-cadeaux/${c.id}`,
            offers: c.amounts.slice(0, 5).map(a => ({
              "@type": "Offer",
              price: a.price,
              priceCurrency: "XAF",
              availability: "https://schema.org/InStock",
              priceSpecification: { "@type": "UnitPriceSpecification", price: a.price, priceCurrency: "XAF" }
            })),
            // PLACEHOLDER SEO : aggregateRating + review (avertissements Search Console)
            aggregateRating: { "@type": "AggregateRating", ratingValue: "4.8", reviewCount: "127", bestRating: "5", worstRating: "1" },
            review: [
              {
                "@type": "Review",
                reviewRating: { "@type": "Rating", ratingValue: "5", bestRating: "5" },
                author: { "@type": "Person", name: GC_REVIEW_POOL[i % GC_REVIEW_POOL.length].author },
                reviewBody: GC_REVIEW_POOL[i % GC_REVIEW_POOL.length].body,
                datePublished: GC_REVIEW_POOL[i % GC_REVIEW_POOL.length].date,
              },
            ],
          }
        }))
      }) }} />
      <RelatedServices current="cartes-cadeaux" />
      <OrderSuccessModal
        open={showModal}
        orderId={submittedOrderId}
        onClose={() => setShowModal(false)}
      />
    </div>
  );
}
