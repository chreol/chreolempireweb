import { sendWelcomeEmail } from "@/lib/emails/welcomeEmail";

type AuthRecord = {
  id: string;
  email: string;
  createdAt: string;
  name: string;
  subscriberNumber: number | null;
  metadata: Record<string, unknown>;
};

function supabaseAuth() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

function headers(key: string) {
  return { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function readNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function mapUser(raw: Record<string, unknown>): AuthRecord | null {
  const id = String(raw.id ?? "");
  const email = String(raw.email ?? "").trim().toLowerCase();
  if (!id || !email) return null;
  const metadata = asRecord(raw.user_metadata);
  const name = String(metadata.full_name ?? metadata.name ?? email.split("@")[0]);
  return {
    id,
    email,
    createdAt: String(raw.created_at ?? ""),
    name,
    subscriberNumber: readNumber(metadata.subscriber_number),
    metadata,
  };
}

export async function listAuthUsers(): Promise<AuthRecord[] | null> {
  const auth = supabaseAuth();
  if (!auth) return null;
  const users: AuthRecord[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const response = await fetch(`${auth.url}/auth/v1/admin/users?page=${page}&per_page=200`, {
      headers: headers(auth.key),
    });
    if (!response.ok) return null;
    const data = await response.json() as { users?: unknown[] };
    const batch = Array.isArray(data.users) ? data.users : [];
    for (const item of batch) {
      const mapped = mapUser(asRecord(item));
      if (mapped) users.push(mapped);
    }
    if (batch.length < 200) return users;
  }
  return users;
}

export async function findAuthUserByEmail(email: string): Promise<AuthRecord | null> {
  const target = email.trim().toLowerCase();
  const users = await listAuthUsers();
  return users?.find((user) => user.email === target) ?? null;
}

function nextSubscriberNumber(users: AuthRecord[]): number {
  const highest = users.reduce((max, user) => Math.max(max, user.subscriberNumber ?? 0), 0);
  return Math.max(highest + 1, users.length + 1);
}

function formatSubscriberNo(value: number): string {
  return String(value).padStart(2, "0");
}

async function sendSignupNotice(input: { name: string; email: string; number: number; total: number }) {
  const dateLabel = new Date().toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const notice = [
    `🆕 Nouvelle inscription : ${input.name} — ${input.email} — ${dateLabel}`,
    `🔢 Inscrit numéro ${formatSubscriberNo(input.number)}`,
    `👥 Total des inscrits : ${input.total}`,
  ].join("\n");
  const safe = (value: string) => value.replace(/[&<>]/g, (char) => (
    char === "&" ? "&amp;" : char === "<" ? "&lt;" : "&gt;"
  ));

  try {
    const adminEmail = process.env.ADMIN_EMAIL ?? "contact@chreolempire.com";
    await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY ?? "" },
      body: JSON.stringify({
        sender: { name: "Chreol Empire", email: process.env.BREVO_SENDER_EMAIL ?? "chreolempire00@gmail.com" },
        to: [{ email: adminEmail, name: "Chreol Empire Admin" }],
        subject: `🆕 Nouvelle inscription : ${input.name} — n° ${formatSubscriberNo(input.number)}`,
        htmlContent: `<p>${safe(notice).split("\n").join("<br>")}</p>`,
      }),
    });
  } catch (error) {
    console.error("[auth/signup] notification email échouée :", error instanceof Error ? error.message : "unknown");
  }

  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) return;
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: notice, disable_web_page_preview: true }),
    });
  } catch (error) {
    console.error("[auth/signup] notification telegram échouée :", error instanceof Error ? error.message : "unknown");
  }
}

export async function announceNewSignup(userId: string, name: string, email: string): Promise<void> {
  const auth = supabaseAuth();
  const users = await listAuthUsers();
  if (!auth || !users) return;
  const current = users.find((user) => user.id === userId);
  if (current?.subscriberNumber) return;

  const number = nextSubscriberNumber(users.filter((user) => user.id !== userId));
  const metadata = { ...(current?.metadata ?? {}), full_name: name || current?.name || email.split("@")[0], subscriber_number: number };
  const updated = await fetch(`${auth.url}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: headers(auth.key),
    body: JSON.stringify({ user_metadata: metadata }),
  });
  if (!updated.ok) {
    console.error("[auth/signup] numéro d'inscrit non enregistré", updated.status);
    return;
  }
  await sendSignupNotice({
    name: name || current?.name || email.split("@")[0],
    email,
    number,
    total: Math.max(users.length, users.some((user) => user.id === userId) ? users.length : users.length + 1),
  });
}

export async function ensureGoogleUser(email: string, name: string): Promise<string | null> {
  const auth = supabaseAuth();
  if (!auth) return null;
  const existing = await findAuthUserByEmail(email);
  if (existing) return existing.id;

  const response = await fetch(`${auth.url}/auth/v1/admin/users`, {
    method: "POST",
    headers: headers(auth.key),
    body: JSON.stringify({
      email,
      email_confirm: true,
      user_metadata: { full_name: name || email.split("@")[0] },
    }),
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = String(body.msg ?? body.message ?? body.error_description ?? "création impossible");
    if (message.toLowerCase().includes("already")) {
      return (await findAuthUserByEmail(email))?.id ?? null;
    }
    console.error("[auth/google] création utilisateur :", message);
    return null;
  }
  const created = mapUser(asRecord(body.user ?? body));
  if (!created) return null;
  await announceNewSignup(created.id, name || created.name, created.email);
  try {
    await sendWelcomeEmail(created.email, name || created.name);
  } catch (error) {
    console.error("[auth/google] email de bienvenue :", error instanceof Error ? error.message : "unknown");
  }
  return created.id;
}

export async function updateAuthPassword(userId: string, password: string): Promise<boolean> {
  const auth = supabaseAuth();
  if (!auth) return false;
  const response = await fetch(`${auth.url}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: headers(auth.key),
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    console.error("[auth/password] mise à jour refusée", response.status);
    return false;
  }
  return true;
}
