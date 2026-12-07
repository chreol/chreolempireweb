import { NextRequest } from "next/server";

const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED  = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const BUCKET   = "payment-proofs";

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.SUPABASE_SERVICE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || "";
}

function sbHeaders(privileged = false) {
  const key = privileged ? serviceKey() : (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "");
  return { apikey: key, Authorization: `Bearer ${key}` };
}

function normalizeMime(file: File): string {
  let mime = (file.type || "").toLowerCase().trim();
  if (mime === "image/jpg" || mime === "image/pjpeg") mime = "image/jpeg";
  if (mime) return mime;
  const lowerName = (file.name || "").toLowerCase();
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".webp")) return "image/webp";
  if (lowerName.endsWith(".gif")) return "image/gif";
  return "";
}

function asDetails(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

async function ensureProofBucket(sbUrl: string) {
  const payload = JSON.stringify({
    id: BUCKET,
    name: BUCKET,
    public: true,
    file_size_limit: MAX_SIZE,
    allowed_mime_types: ALLOWED,
  });
  try {
    const createRes = await fetch(`${sbUrl}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...sbHeaders(true), "Content-Type": "application/json" },
      body: payload,
    });
    if (!createRes.ok) {
      await fetch(`${sbUrl}/storage/v1/bucket/${BUCKET}`, {
        method: "PUT",
        headers: { ...sbHeaders(true), "Content-Type": "application/json" },
        body: payload,
      }).catch(() => {});
    }
  } catch (err) {
    console.error("[upload-proof] ensureProofBucket error:", err);
  }
}

async function sendTelegramPhoto(photoUrl: string, caption: string, waNum: string) {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.error("[upload-proof] Telegram non configuré (TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID manquant)");
    return;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        photo: photoUrl,
        caption,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[
            { text: "💬 WhatsApp client", url: `https://wa.me/${waNum}` },
          ]],
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[upload-proof] Telegram sendPhoto error:", res.status, errText);
    }
  } catch (err) {
    console.error("[upload-proof] Telegram sendPhoto exception:", err);
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!sbUrl) return Response.json({ error: "Supabase non configuré" }, { status: 503 });

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json({ error: "Corps de requête invalide" }, { status: 400 });
  }

  const orderId = (formData.get("orderId") as string | null)?.trim();
  const file    = formData.get("file") as File | null;

  if (!orderId) return Response.json({ error: "orderId requis" }, { status: 400 });
  if (!file)    return Response.json({ error: "Fichier requis" }, { status: 400 });

  const mime = normalizeMime(file);
  if (!ALLOWED.includes(mime)) return Response.json({ error: "Format non accepté (jpeg/png/webp/gif)" }, { status: 400 });
  if (file.size > MAX_SIZE) return Response.json({ error: "Fichier trop lourd (max 5 Mo)" }, { status: 400 });

  const ext       = mime.split("/")[1].replace("jpeg", "jpg");
  const safeOrder = orderId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "commande";
  const filename  = `${safeOrder}/${Date.now()}.${ext}`;

  await ensureProofBucket(sbUrl);

  // ── Upload vers Supabase Storage (bucket public "payment-proofs") ──────────
  const uploadRes = await fetch(
    `${sbUrl}/storage/v1/object/${BUCKET}/${filename}`,
    {
      method: "POST",
      headers: {
        ...sbHeaders(true),
        "Content-Type": mime,
        "x-upsert": "true",
      },
      body: await file.arrayBuffer(),
    },
  );

  if (!uploadRes.ok) {
    const rawDetail = await uploadRes.text().catch(() => "");
    console.error("[upload-proof] Storage error", uploadRes.status, rawDetail);
    const denied = uploadRes.status === 401 || uploadRes.status === 403;
    return Response.json({ error: denied ? "L'envoi de la capture a été refusé." : "Erreur upload — vérifiez que le bucket payment-proofs existe" }, { status: 502 });
  }

  const proofUrl = `${sbUrl}/storage/v1/object/public/${BUCKET}/${filename}`;

  // ── Récupère infos commande existante pour conserver details + notif Telegram ─
  const orderRes = await fetch(
    `${sbUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=id,summary,total,client_name,client_phone,details`,
    { headers: sbHeaders(true) },
  ).catch((err) => {
    console.error("[upload-proof] Fetch order error:", err);
    return null;
  });

  const orders = orderRes?.ok ? await orderRes.json().catch(() => []) : [];
  const order  = Array.isArray(orders) ? orders[0] : null;
  const mergedDetails = { ...asDetails(order?.details), payment_proof_url: proofUrl };

  // ── PATCH commande avec details.payment_proof_url (et proof_url si colonne présente) ─
  try {
    let patchRes = await fetch(
      `${sbUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`,
      {
        method: "PATCH",
        headers: { ...sbHeaders(true), "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ proof_url: proofUrl, details: mergedDetails }),
      },
    );
    if (!patchRes.ok) {
      const errBody = await patchRes.text().catch(() => "");
      if (/proof_url|PGRST204|schema cache/i.test(errBody)) {
        patchRes = await fetch(
          `${sbUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`,
          {
            method: "PATCH",
            headers: { ...sbHeaders(true), "Content-Type": "application/json", Prefer: "return=minimal" },
            body: JSON.stringify({ details: mergedDetails }),
          },
        );
      }
      if (!patchRes.ok) {
        console.error("[upload-proof] PATCH order error:", patchRes.status, await patchRes.text().catch(() => ""));
      }
    }
  } catch (err) {
    console.error("[upload-proof] PATCH order exception:", err);
  }

  // ── Notification Telegram (sendPhoto) ───────────────────────────────────────
  if (order) {
    const ref     = orderId.slice(-8).toUpperCase();
    const waNum   = String(order.client_phone ?? "").replace(/\D/g, "");
    const waFull  = waNum.startsWith("237") ? waNum : `237${waNum}`;
    const caption = [
      `📎 <b>Preuve de paiement reçue</b>`,
      `📦 Commande <b>#${ref}</b>`,
      `👤 ${order.client_name ?? "Client"}`,
      `💰 ${Number(order.total ?? 0).toLocaleString("fr-FR")} FCFA`,
      `✅ À traiter dans votre dashboard admin`,
    ].join("\n");

    await sendTelegramPhoto(proofUrl, caption, waFull);
  }

  return Response.json({ ok: true, url: proofUrl });
}
