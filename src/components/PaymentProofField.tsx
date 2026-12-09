"use client";

import { CONTACT } from "@/lib/services";

export const PROOF_REQUIRED_MESSAGE = "Veuillez joindre la capture d'écran de votre paiement pour continuer.";

export function proofHelpWhatsApp(orderId: string): string {
  const text = `Bonjour CHREOL EMPIRE, je souhaite payer ma commande ${orderId} mais je n'arrive pas à joindre ma preuve de paiement sur le site.`;
  const phone = CONTACT.whatsapp.replace(/\D/g, "");
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export async function uploadPaymentProof(orderId: string, file: File): Promise<string> {
  const body = new FormData();
  body.append("orderId", orderId);
  body.append("file", file);
  const res = await fetch("/api/upload-proof", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.url !== "string" || !data.url) {
    throw new Error(typeof data.error === "string" ? data.error : "Envoi de la capture impossible");
  }
  return data.url;
}

export default function PaymentProofField({
  fileName,
  error,
  onFile,
}: {
  fileName: string;
  error: string;
  onFile: (file: File | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
      <label className="flex flex-col gap-1.5">
        <span>PREUVE DE PAIEMENT (OPTIONNELLE)</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(event) => onFile(event.target.files?.[0] ?? null)}
          className="min-h-11 w-full rounded-xl px-3 py-2 text-sm font-normal text-white"
          style={{ background: "#0C0C0C", boxShadow: error ? "0 0 0 1px #EF4444" : "0 0 0 1px rgba(255,255,255,0.08)" }}
        />
      </label>
      <span className="font-normal text-[11px]" style={{ color: "var(--text-secondary)" }}>
        Joignez votre capture maintenant si vous l&apos;avez, sinon vous pourrez l&apos;envoyer sur WhatsApp ou depuis l&apos;historique.
      </span>
      {fileName ? <span className="font-normal text-white/70">{fileName}</span> : null}
      {error ? <span className="font-bold text-red-300">{error}</span> : null}
    </div>
  );
}
