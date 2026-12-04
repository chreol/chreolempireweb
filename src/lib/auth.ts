import { getServerSession } from "next-auth";
import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { SupabaseAdapter } from "@auth/supabase-adapter";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { ensureGoogleUser } from "@/lib/authUsers";
import { sendWelcomeEmail } from "@/lib/emails/welcomeEmail";

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder";
const secureCookie = process.env.NEXTAUTH_URL?.startsWith("https://") ?? false;
const cookiePrefix = secureCookie ? "__Secure-" : "";

console.log("[Auth] NextAuth Secret loaded:", Boolean(process.env.NEXTAUTH_SECRET));
console.log("[Auth] NEXTAUTH_SECRET length >= 32:", (process.env.NEXTAUTH_SECRET ?? "").length >= 32);
console.log("[Auth] SUPABASE_URL loaded:", Boolean(process.env.SUPABASE_URL));
console.log("[Auth] NEXT_PUBLIC_SUPABASE_URL loaded:", Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL));
console.log("[Auth] SUPABASE_SERVICE_ROLE_KEY loaded:", Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY));
console.log("[Auth][Google] GOOGLE_CLIENT_ID:", (process.env.GOOGLE_CLIENT_ID ?? "").slice(0, 12));
console.log("[Auth][Google] GOOGLE_CLIENT_SECRET loaded:", Boolean(process.env.GOOGLE_CLIENT_SECRET));
console.log("[Auth][Google] NEXTAUTH_URL:", process.env.NEXTAUTH_URL);

async function nextAuthSchemaReady(): Promise<boolean> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  try {
    const response = await fetch(`${url}/rest/v1/users?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Accept-Profile": "next_auth",
      },
    });
    if (response.ok) return true;
    const body = await response.text();
    console.error("[Auth] next_auth inaccessible:", response.status, body.slice(0, 180));
    return false;
  } catch (error) {
    console.error("[Auth] next_auth probe failed:", error instanceof Error ? error.message : "unknown");
    return false;
  }
}

const nextAuthSchemaExposed = await nextAuthSchemaReady();
console.log("[Auth] next_auth schema accessible:", nextAuthSchemaExposed);
console.log("[Auth] adapter:", nextAuthSchemaExposed ? "SupabaseAdapter" : "fallback jwt + auth.users");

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
  adapter: nextAuthSchemaExposed
    ? SupabaseAdapter({
        url: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || supabaseUrl,
        secret: process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseServiceKey,
      })
    : undefined,
  providers: [
    Credentials({
      id: "credentials",
      name: "Email",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email;
        const password = credentials?.password;
        if (!email || !password) return null;
        const supabase = createAdminSupabaseClient();
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error || !data?.user) {
          console.error("[Auth][Credentials] authorize", error?.message ?? "utilisateur introuvable");
          if (error?.message?.toLowerCase().includes("not confirmed")) {
            throw new Error("Email non confirmé.");
          }
          return null;
        }
        const user = data.user;
        console.log("[Auth][Credentials] authorize ok", user.email ?? email);
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const name =
          (typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null) ??
          user.email ??
          email;
        return { id: user.id, email: user.email ?? email, name };
      },
    }),
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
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
        const id = await ensureGoogleUser(user.email.trim().toLowerCase(), user.name?.trim() || user.email.split("@")[0]);
        if (id) user.id = id;
      }
      console.log(`[Auth] Tentative de connexion réussie pour : ${address}`);
      return true;
    },
    async jwt({ token, user }) {
      const userId = user ? (user as { id?: string }).id : undefined;
      if (userId) token.id = userId;
      return token;
    },
    async session({ session, token }) {
      const userId = (token.id as string) ?? (token.sub as string) ?? undefined;
      if (session.user && userId) {
        (session.user as { id?: string }).id = userId;
      }
      return session;
    },
  },
};

/** Session serveur NextAuth v4. Le helper `auth()` de la v5 n'existe pas dans ce paquet. */
export function auth() {
  return getServerSession(authOptions);
}
