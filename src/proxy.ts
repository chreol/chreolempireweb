import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getAdminSecret, verifyAdminToken } from "@/lib/adminAuth";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Ne jamais bloquer NextAuth (Google OAuth / Credentials) ni le callback Supabase
  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // Ne pas protéger la page de login admin elle-même → évite la boucle infinie
  if (pathname === "/admin/login") return NextResponse.next();

  if (pathname.startsWith("/admin")) {
    const token  = req.cookies.get("admin_token")?.value ?? "";
    const secret = getAdminSecret();
    if (!secret || !(await verifyAdminToken(token, secret))) {
      const login = req.nextUrl.clone();
      login.pathname = "/admin/login";
      return NextResponse.redirect(login);
    }
  }

  let response = NextResponse.next({ request: req });

  // Rafraîchir la session Supabase sans bloquer /auth/callback, /signin, /signup, /reset-password
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (supabaseUrl && supabaseAnonKey) {
    try {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          getAll() {
            return req.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
            response = NextResponse.next({ request: req });
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options),
            );
          },
        },
      });
      await supabase.auth.getUser();
    } catch (error) {
      console.error("[proxy] Supabase session refresh error:", error instanceof Error ? error.message : "unknown");
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
