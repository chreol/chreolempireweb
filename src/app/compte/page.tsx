import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { findAuthUserByEmail, getAuthUserById } from "@/lib/authUsers";
import CompteDashboard from "./CompteDashboard";

async function accountMeta(userId: string | undefined, email: string): Promise<{ createdAt: string | null; phone: string }> {
  if (userId) {
    try {
      const record = await getAuthUserById(userId);
      if (record) return { createdAt: record.createdAt || null, phone: record.phone };
    } catch (error) {
      console.error("[compte] profil indisponible", error);
    }
  }
  if (!email || email === "Non renseigné") return { createdAt: null, phone: "" };
  const found = await findAuthUserByEmail(email);
  return { createdAt: found?.createdAt || null, phone: found?.phone ?? "" };
}

export default async function ComptePage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");

  const user = session.user as { id?: string; name?: string | null; email?: string | null; phone?: string | null };
  const name = user.name?.trim() || user.email?.split("@")[0] || "Client";
  const email = user.email?.trim() || "Non renseigné";
  const meta = await accountMeta(user.id, email);
  const phone = meta.phone || (typeof user.phone === "string" ? user.phone.trim() : "");

  return <CompteDashboard name={name} email={email} phone={phone} createdAt={meta.createdAt} />;
}
