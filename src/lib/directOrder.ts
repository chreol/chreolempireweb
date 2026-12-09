"use client";

import { uploadPaymentProof } from "@/components/PaymentProofField";

/**
 * Envoie une preuve optionnelle puis enregistre et notifie la commande via /api/notify-order.
 * L'absence de capture ne bloque jamais la commande.
 */
export async function submitDirectOrder({
  orderId,
  payload,
  proofFile,
}: {
  orderId: string;
  payload: Record<string, unknown>;
  proofFile?: File | null;
}): Promise<{ ok: boolean; proofUrl?: string; error?: string }> {
  let proofUrl: string | undefined;
  if (proofFile) {
    try {
      proofUrl = await uploadPaymentProof(orderId, proofFile);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Envoi de la capture impossible",
      };
    }
  }

  try {
    const res = await fetch("/api/notify-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        orderId,
        ...(proofUrl ? { paymentProofUrl: proofUrl } : {}),
      }),
    });
    const data = await res.json().catch(() => ({} as { error?: string }));
    if (!res.ok) {
      return {
        ok: false,
        proofUrl,
        error: typeof data.error === "string" ? data.error : "Impossible d'enregistrer la commande.",
      };
    }
    return { ok: true, proofUrl };
  } catch {
    return {
      ok: false,
      proofUrl,
      error: "Impossible de joindre le serveur de notification. Réessayez.",
    };
  }
}
