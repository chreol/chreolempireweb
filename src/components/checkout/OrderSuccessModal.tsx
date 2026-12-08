"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowRight, LayoutGrid, PackageCheck, ShoppingCart, Sparkles, X } from "lucide-react";

interface OrderSuccessModalProps {
  open: boolean;
  orderId?: string | null;
  onClose?: () => void;
}

export default function OrderSuccessModal({ open, orderId, onClose }: OrderSuccessModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const shortRef = orderId ? orderId.slice(-8).toUpperCase() : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-success-title"
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.82)", backdropFilter: "blur(8px)" }}
      onClick={() => onClose?.()}
    >
      <div
        className="relative w-full max-w-md rounded-3xl p-6 sm:p-7 text-center"
        style={{
          background: "linear-gradient(160deg, #14110A 0%, #0A0A0A 55%, #110E08 100%)",
          boxShadow:
            "0 0 0 1px rgba(201, 168, 76, 0.38), 0 24px 64px rgba(0, 0, 0, 0.88), 0 0 48px rgba(201, 168, 76, 0.14)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full text-white/60 transition-[opacity,transform,color] duration-150 ease-out hover:text-white active:scale-[0.96]"
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.1)",
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div
          className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl"
          style={{
            background: "linear-gradient(135deg, rgba(201, 168, 76, 0.22), rgba(201, 168, 76, 0.06))",
            boxShadow: "0 0 0 1px rgba(201, 168, 76, 0.4)",
            color: "#C9A84C",
          }}
        >
          <PackageCheck className="h-7 w-7" />
        </div>

        <h2
          id="order-success-title"
          className="text-balance text-xl sm:text-2xl font-black tracking-tight text-white"
        >
          🎉 Commande enregistrée avec succès !
        </h2>

        <p className="text-pretty mt-2 text-sm text-white/70">
          Nous traitons votre demande.
        </p>

        {shortRef && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold"
            style={{
              background: "rgba(201, 168, 76, 0.1)",
              boxShadow: "0 0 0 1px rgba(201, 168, 76, 0.28)",
              color: "#C9A84C",
            }}
          >
            <span className="text-white/50">Réf.</span>
            <span className="font-mono tabular-nums tracking-wider">#{shortRef}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <Link
            href="/historique"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-black text-black transition-[opacity,transform] duration-150 ease-out hover:opacity-90 active:scale-[0.96]"
            style={{
              background: "linear-gradient(135deg, #E2C15A 0%, #C9A84C 100%)",
              boxShadow: "0 8px 24px rgba(201, 168, 76, 0.28)",
            }}
          >
            <span>Suivre ma commande</span>
            <ArrowRight className="h-4 w-4" />
          </Link>

          <Link
            href="/services"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-white transition-[opacity,transform,background-color] duration-150 ease-out hover:bg-[#1E1E1E] active:scale-[0.96]"
            style={{
              background: "#151515",
              boxShadow: "0 0 0 1px rgba(201, 168, 76, 0.3)",
            }}
          >
            <LayoutGrid className="h-4 w-4 text-[#C9A84C]" />
            <span>Voir mes services</span>
          </Link>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Link
              href="/cart"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white transition-[opacity,transform,background-color] duration-150 ease-out hover:bg-white/[0.06] active:scale-[0.96]"
              style={{
                background: "rgba(255, 255, 255, 0.03)",
                boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.14)",
              }}
            >
              <ShoppingCart className="h-4 w-4 text-[#C9A84C]" />
              <span>Aller au panier</span>
            </Link>

            <Link
              href="/promo"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition-[opacity,transform,background-color] duration-150 ease-out hover:bg-white/[0.06] active:scale-[0.96]"
              style={{
                background: "rgba(201, 168, 76, 0.08)",
                boxShadow: "0 0 0 1px rgba(201, 168, 76, 0.35)",
                color: "#C9A84C",
              }}
            >
              <Sparkles className="h-4 w-4" />
              <span>Voir les promos</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
