// @ts-expect-error -- ws n'embarque pas de déclarations TypeScript sans @types/ws
import ws from "ws";
if (typeof global.WebSocket === "undefined") {
  global.WebSocket = ws;
}

import { getServerSession } from "next-auth";
import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { ensureGoogleUser, findAuthUserByEmail } from "@/lib/authUsers";
import { sendWelcomeEmail } from "@/lib/emails/welcomeEmail";

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder";
if (process.env.VERCEL && !(process.env.NEXTAUTH_URL ?? "").startsWith("https://")) {
  process.env.NEXTAUTH_URL = "https://shop.chreolempire.com";
}
const secureCookie = (process.env.NEXTAUTH_URL ?? "").startsWith("https://") || process.env.VERCEL === "1";
const cookiePrefix = secureCookie ? "__Secure-" : "";

console.log("[Auth] NextAuth Secret loaded:", Boolean(process.env.NEXTAUTH_SECRET));
console.log("[Auth] NEXTAUTH_SECRET length >= 32:", (process.env.NEXTAUTH_SECRET ?? "").length >= 32);
console.log("[Auth] SUPABASE_URL loaded:", Boolean(process.env.SUPABASE_URL));
console.log("[Auth] NEXT_PUBLIC_SUPABASE_URL loaded:", Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL));
console.log("[Auth] SUPABASE_SERVICE_ROLE_KEY loaded:", Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY));
console.log("[Auth][Google] GOOGLE_CLIENT_ID:", (process.env.GOOGLE_CLIENT_ID ?? "").slice(0, 12));
console.log("[Auth][Google] GOOGLE_CLIENT_SECRET loaded:", Boolean(process.env.GOOGLE_CLIENT_SECRET));
console.log("[Auth][Google] NEXTAUTH_URL:", process.env.NEXTAUTH_URL);
console.log("[Auth] session: jwt + auth.users");

function createAdminSupabaseClient() {
  return createSupabaseAdminClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const authOptions: NextAuthOptions = {
  // Secret explicite (l'App Router peut parfois ne pas injecter NEXTAUTH_SECRET correctement)
  secret: process.env.NEXTAUTH_SECRET,
  useSecureCookies: secureCookie,
  cookies: {
    sessionToken: {
      name: `${cookiePrefix}next-auth.session-token`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie },
    },
    callbackUrl: {
      name: `${cookiePrefix}next-auth.callback-url`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie },
    },
    csrfToken: {
      name: `${secureCookie ? "__Host-" : ""}next-auth.csrf-token`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie },
    },
    pkceCodeVerifier: {
      name: `${cookiePrefix}next-auth.pkce.code_verifier`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie, maxAge: 60 * 15 },
    },
    state: {
      name: `${cookiePrefix}next-auth.state`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie, maxAge: 60 * 15 },
    },
    nonce: {
      name: `${cookiePrefix}next-auth.nonce`,
      options: { httpOnly: true, sameSite: "lax", path: "/", secure: secureCookie },
    },
  },
  providers: [
    Credentials({
      id: "credentials",
      name: "Email",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        const rawEmail = credentials?.email ?? "";
        const email = rawEmail.trim().toLowerCase();
        const password = credentials?.password ?? "";
        console.log("[Auth][Credentials] authorize tentative :", {
          rawEmailProvided: Boolean(rawEmail),
          normalizedEmail: email || "<vide>",
          supabaseUrlConfigured: Boolean(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
          serviceKeyConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        });
        if (!email || !password) {
          console.warn("[Auth][Credentials] authorize abandon : email ou mot de passe manquant");
          return null;
        }
        let data: { user: { id: string; email?: string; email_confirmed_at?: string | null; user_metadata?: Record<string, unknown> } | null } | null = null;
        let error: { name?: string; code?: string; status?: number; message?: string } | null = null;
        try {
          const supabase = createAdminSupabaseClient();
          const res = await supabase.auth.signInWithPassword({ email, password });
          data = res.data;
          error = res.error;
        } catch (err) {
          console.error("[Auth][Credentials] authorize exception :", {
            email,
            error: err instanceof Error ? err.message : String(err),
          });
          return null;
        }
        if (error || !data?.user) {
          console.error("[Auth][Credentials] authorize erreur Supabase :", {
            email,
            code: error?.code ?? null,
            message: error?.message ?? "utilisateur introuvable",
            status: error?.status ?? null,
            name: error?.name ?? null,
          });
          if (
            error?.code === "email_not_confirmed" ||
            error?.message?.toLowerCase().includes("not confirmed")
          ) {
            throw new Error("Veuillez confirmer votre adresse email avant de vous connecter.");
          }
          if (
            error?.code === "invalid_credentials" ||
            error?.message?.toLowerCase().includes("invalid login credentials")
          ) {
            console.error("[Auth][Credentials] invalid_credentials : vérifier l'existence de l'utilisateur dans Supabase Auth et la présence d'un mot de passe.", {
              email,
            });
            throw new Error("Email ou mot de passe incorrect.");
          }
          return null;
        }
        const user = data.user;
        console.log("[Auth][Credentials] authorize ok :", {
          id: user.id,
          email: user.email ?? email,
          emailConfirmedAt: user.email_confirmed_at ?? null,
        });
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const name =
          (typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null) ??
          user.email ??
          email;
        const phone = typeof meta.phone === "string" ? meta.phone.trim() : "";
        return { id: user.id, email: user.email ?? email, name, phone };
      },
    }),
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      issuer: "https://accounts.google.com",
      wellKnown: "",
      authorization: {
        url: "https://accounts.google.com/o/oauth2/v2/auth",
        params: {
          prompt: "select_account",
          scope: "openid email profile",
          response_type: "code",
        },
      },
      token: "https://oauth2.googleapis.com/token",
      userinfo: "https://openidconnect.googleapis.com/v1/userinfo",
      jwks_endpoint: "https://www.googleapis.com/oauth2/v3/certs",
      checks: ["pkce", "state"],
    }),
    // Apple désactivé : aucun client Apple n'est configuré pour la boutique.
    // Apple({
    //   clientId: process.env.APPLE_CLIENT_ID ?? "",
    //   clientSecret: process.env.APPLE_CLIENT_SECRET ?? "",
    // }),
  ],
  // Page de connexion NextAuth (doit correspondre à la route /signin existante)
  pages: { signIn: "/signin" },
  session: { strategy: "jwt" },
  events: {
    async createUser({ user }) {
      try {
        if (!user.email) return;
        await sendWelcomeEmail(user.email, user.name?.trim() || user.email.split("@")[0]);
      } catch (error) {
        console.error("[Auth][welcome]", error instanceof Error ? error.message : "unknown");
      }
    },
  },
  logger: {
    error(code, metadata) {
      const record = metadata && typeof metadata === "object" ? metadata as Record<string, unknown> : {};
      const nested = record.error;
      console.error("[Auth][Google]", {
        code,
        error: nested instanceof Error ? nested.message : typeof nested === "string" ? nested : undefined,
        error_description: typeof record.error_description === "string" ? record.error_description : undefined,
        error_uri: typeof record.error_uri === "string" ? record.error_uri : undefined,
        message: metadata instanceof Error ? metadata.message : undefined,
      });
    },
  },
  callbacks: {
    async redirect({ url, baseUrl }) {
      try {
        const target = new URL(url, baseUrl);
        if (target.origin !== new URL(baseUrl).origin) return `${baseUrl}/compte`;
        if (target.pathname === "/signin" && !target.searchParams.has("error")) return `${baseUrl}/compte`;
        return target.toString();
      } catch {
        return `${baseUrl}/compte`;
      }
    },
    async signIn({ user, account }) {
      const details = account as { provider?: string; error?: string; error_description?: string; error_uri?: string } | null | undefined;
      const address = user?.email?.trim().toLowerCase() || "inconnu";
      console.log("[Auth] signIn", {
        provider: details?.provider ?? "inconnu",
        email: address,
        error: details?.error,
        error_description: details?.error_description,
        error_uri: details?.error_uri,
      });
      if (details?.error || details?.error_description || details?.error_uri) {
        console.error("[Auth][Google] signIn", {
          error: details.error,
          error_description: details.error_description,
          error_uri: details.error_uri,
        });
        return false;
      }
      if (details?.provider === "google" && user?.email) {
        try {
          const id = await ensureGoogleUser(user.email.trim().toLowerCase(), user.name?.trim() || user.email.split("@")[0]);
          if (id) user.id = id;
        } catch (error) {
          console.error("[auth/google] création utilisateur :", error instanceof Error ? error.message : "unknown");
        }
      }
      console.log(`[Auth] Tentative de connexion réussie pour : ${address}`);
      return true;
    },
    async jwt({ token, user, trigger, session }) {
      const userId = user ? (user as { id?: string }).id : undefined;
      if (userId) token.id = userId;
      const userPhone = user ? (user as { phone?: string }).phone : undefined;
      if (typeof userPhone === "string" && userPhone.trim()) {
        token.phone = userPhone.trim();
        token.phoneChecked = true;
      } else if (!token.phone && !token.phoneChecked && typeof token.email === "string" && token.email) {
        token.phoneChecked = true;
        try {
          const found = await findAuthUserByEmail(token.email);
          if (found?.phone) token.phone = found.phone;
        } catch { /* non bloquant */ }
      }
      if (trigger === "update" && session && typeof session === "object") {
        const s = session as { phone?: unknown; name?: unknown };
        if (typeof s.phone === "string") {
          token.phone = s.phone.trim();
          token.phoneChecked = true;
        }
        if (typeof s.name === "string" && s.name.trim()) token.name = s.name.trim();
      }
      return token;
    },
    async session({ session, token }) {
      const userId = (token.id as string) ?? (token.sub as string) ?? undefined;
      if (session.user && userId) {
        (session.user as { id?: string }).id = userId;
      }
      if (session.user && typeof token.phone === "string") {
        (session.user as { phone?: string }).phone = token.phone;
      }
      return session;
    },
  },
};

/** Session serveur NextAuth v4. Le helper `auth()` de la v5 n'existe pas dans ce paquet. */
export function auth() {
  return getServerSession(authOptions);
}
