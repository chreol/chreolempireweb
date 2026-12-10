import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { auth } from "@/lib/auth";
import { isAuthorizedInternal, unauthorized } from "@/lib/internalAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SELECT_COLUMNS = "id,user_id,summary,total,status,payment_status,payment_method,client_name,client_email,client_phone,details,created_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&");
}

// Commandes client (historique) : récupérées depuis Supabase via client Admin (bypass RLS).
export async function GET(req: NextRequest): Promise<Response> {
  if (!isAuthorizedInternal(req)) return unauthorized();

  const sbUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";
  const key = serviceRoleKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  if (!sbUrl || !key) {
    console.error("[api/orders] Supabase non configuré :", { hasUrl: Boolean(sbUrl), hasKey: Boolean(key) });
    return Response.json({ error: "non configure" }, { status: 503 });
  }
  if (!serviceRoleKey) {
    console.warn("[api/orders] SUPABASE_SERVICE_ROLE_KEY absente, fallback sur la clé anon (RLS actif).");
  }

  const session = await auth();
  const sessionUser = session?.user as { id?: string; email?: string | null } | undefined;
  const sessionUserId = sessionUser?.id?.trim() || null;
  const sessionEmail = sessionUser?.email ? sessionUser.email.toLowerCase().trim() : null;

  const { searchParams } = new URL(req.url);
  const paramEmail = searchParams.get("email")?.toLowerCase().trim() || null;
  const paramUserId = searchParams.get("userId")?.trim() || null;

  const effectiveUserId = sessionUserId || paramUserId || null;
  const effectiveEmail = sessionEmail || paramEmail || null;

  console.log("[api/orders] Session:", {
    sessionUserId,
    sessionEmail,
    paramUserId,
    paramEmail,
    effectiveUserId,
    effectiveEmail,
    hasServiceRoleKey: Boolean(serviceRoleKey),
  });

  if (!effectiveEmail && !effectiveUserId) {
    return Response.json({ error: "email ou userId requis" }, { status: 400 });
  }

  const supabaseAdmin = createClient(sbUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const validUuid = Boolean(effectiveUserId && UUID_RE.test(effectiveUserId));
  let query = supabaseAdmin
    .from("orders")
    .select(SELECT_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(50);

  if (validUuid && effectiveUserId && effectiveEmail) {
    const escaped = escapeLike(effectiveEmail);
    query = query.or(`user_id.eq.${effectiveUserId},client_email.ilike.${escaped}`);
  } else if (validUuid && effectiveUserId) {
    query = query.eq("user_id", effectiveUserId);
  } else if (effectiveEmail) {
    query = query.ilike("client_email", escapeLike(effectiveEmail));
  } else if (effectiveUserId) {
    query = query.eq("user_id", effectiveUserId);
  }

  let { data, error } = await query;

  // Fallback de sécurité si le filtre user_id échoue (ex: colonne ou format inattendu)
  if (error && effectiveEmail) {
    console.warn("[api/orders] Erreur requête avec user_id, fallback par client_email :", error);
    const fallback = await supabaseAdmin
      .from("orders")
      .select(SELECT_COLUMNS)
      .ilike("client_email", escapeLike(effectiveEmail))
      .order("created_at", { ascending: false })
      .limit(50);
    data = fallback.data;
    error = fallback.error;
  }

  console.log("[api/orders] Résultat brut Supabase:", { data, error });

  if (error) {
    return Response.json({ error: "Erreur Supabase" }, { status: 502 });
  }

  return Response.json(Array.isArray(data) ? data : [], {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}
