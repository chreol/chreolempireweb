import { COMPANY } from "@/lib/companyInfo";

const SHOP_URL = "https://shop.chreolempire.com";
const LOGO_URL = `${SHOP_URL}/logo.png`;
const STAMP_URL = `${SHOP_URL}/Cachet/${encodeURIComponent("Cachet CHREOL EMPIRE SARL.png")}`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });
}

export function generateWelcomeEmail(name: string): string {
  const safeName = escapeHtml(name.trim() || "Client");

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bienvenue chez CHREOL EMPIRE</title>
</head>
<body style="margin:0;padding:0;background:#0A0A0A;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0A0A0A;margin:0;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#111111;border:1px solid #C59A4A;border-radius:20px;">
          <tr>
            <td align="center" style="padding:32px 24px 12px;">
              <img src="${LOGO_URL}" width="72" height="72" alt="CHREOL EMPIRE" style="display:block;border:0;border-radius:999px;outline:1px solid rgba(255,255,255,0.12);">
              <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.2;font-weight:800;color:#F5F5F5;">CHREOL EMPIRE</p>
              <p style="margin:6px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#C59A4A;">Le Premium des Services Digitaux</p>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 28px 8px;font-family:Arial,Helvetica,sans-serif;color:#F5F5F5;">
              <p style="margin:0 0 14px;font-size:16px;line-height:1.5;">Bonjour ${safeName},</p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#E8E8E8;">Bienvenue dans la maison CHREOL EMPIRE. Votre compte est prêt : vous pouvez suivre vos commandes et profiter de nos services digitaux, livrés avec le même soin qu'en boutique.</p>
              <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#C59A4A;">✨ Ce que vous pouvez commander</p>
              <ul style="margin:0 0 16px;padding:0 0 0 18px;font-size:14px;line-height:1.7;color:#E8E8E8;">
                <li>🎮 Cartes Cadeaux — PSN, iTunes, Roblox</li>
                <li>₿ Crypto — USDT, BTC et autres actifs</li>
                <li>💳 UBA — carte et recharge Cameroun</li>
                <li>💸 PayPal — achat et vente de solde</li>
              </ul>
              <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#C59A4A;">💳 Paiement</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#E8E8E8;">MTN MoMo et Orange Money sont acceptés. ⏱️ Livraison habituelle en 15–30 minutes après confirmation du paiement.</p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:8px 28px 28px;">
              <a href="${SHOP_URL}" style="display:inline-block;background:#C59A4A;color:#0A0A0A;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;text-decoration:none;padding:14px 28px;border-radius:14px;">Découvrir la boutique</a>
            </td>
          </tr>
          <tr>
            <td style="padding:0 28px 28px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0;font-size:14px;line-height:1.6;color:#F5F5F5;">La Direction Générale,<br><strong>CHREOL EMPIRE SARL</strong></p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:8px 28px 28px;border-top:1px solid rgba(197,154,74,0.35);">
              <img src="${STAMP_URL}" width="120" alt="Cachet CHREOL EMPIRE SARL" style="display:block;margin:16px auto 12px;border:0;">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.6;color:#BDBDBD;">
                ${COMPANY.name}<br>
                RCCM : ${COMPANY.rccm}<br>
                NIU : ${COMPANY.niu}<br>
                ${escapeHtml(COMPANY.headquarters)}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendWelcomeEmail(email: string, name: string): Promise<void> {
  try {
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey) {
      console.error("[welcome] BREVO_API_KEY manquante");
      return;
    }
    const senderId = process.env.BREVO_SENDER_ID;
    const sender = senderId
      ? { id: Number(senderId) }
      : { name: "Chreol Empire", email: process.env.BREVO_SENDER_EMAIL ?? "contact@chreolempire.com" };
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": apiKey },
      body: JSON.stringify({
        sender,
        to: [{ email, name: name.trim() || "Client" }],
        subject: "Bienvenue chez CHREOL EMPIRE",
        htmlContent: generateWelcomeEmail(name),
      }),
    });
    if (!response.ok) {
      console.error("[welcome] Brevo", response.status);
    }
  } catch (error) {
    console.error("[welcome] envoi échoué :", error instanceof Error ? error.message : "unknown");
  }
}
