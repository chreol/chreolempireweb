"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { ClientInfo, loadClientInfo, saveClientInfo } from "@/lib/clientInfo";
import { normalizeOrderPhone, splitPhone } from "@/lib/cmPhone";

type SessionUserShape = {
  id?: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type AccountContact = {
  authenticated: boolean;
  sessionUserId: string | null;
  accountName: string;
  accountEmail: string;
  accountPhone: string;
  accountDial: string;
  accountLocalPhone: string;
  profileSaving: boolean;
  persistContact: (opts: {
    name?: string;
    email?: string;
    phone?: string;
    syncProfile?: boolean;
  }) => Promise<boolean>;
};

export function useAccountContact(): AccountContact {
  const { data: session, status, update } = useSession();
  const [savedInfo, setSavedInfo] = useState<ClientInfo | null>(null);
  const [profilePhone, setProfilePhone] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);

  const user = session?.user as SessionUserShape | undefined;
  const sessionUserId = user?.id?.trim() || null;
  const sessionEmail = user?.email?.trim().toLowerCase() || "";
  const sessionName = user?.name?.trim() || "";
  const sessionPhone = typeof user?.phone === "string" ? user.phone.trim() : "";
  const authenticated = status === "authenticated";

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) setSavedInfo(loadClientInfo());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!authenticated || sessionPhone) return;
    let cancelled = false;
    fetch("/api/account/profile", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { phone?: unknown; name?: unknown } | null) => {
        if (cancelled || !data) return;
        if (typeof data.phone === "string" && data.phone.trim()) {
          setProfilePhone(data.phone.trim());
        }
        if (typeof data.name === "string" && data.name.trim()) {
          setProfileName(data.name.trim());
        }
      })
      .catch(() => { /* non bloquant */ });
    return () => {
      cancelled = true;
    };
  }, [authenticated, sessionPhone]);

  const accountEmail = sessionEmail || savedInfo?.email || "";
  const accountName = sessionName || profileName || savedInfo?.name || "";
  const rawAccountPhone = sessionPhone || profilePhone || savedInfo?.phone || "";
  const accountPhone = useMemo(() => {
    if (!rawAccountPhone) return "";
    return normalizeOrderPhone(rawAccountPhone) ?? rawAccountPhone.trim();
  }, [rawAccountPhone]);

  const parts = useMemo(
    () => (accountPhone ? splitPhone(accountPhone) : { dial: "+237", local: "" }),
    [accountPhone],
  );

  const persistContact = useCallback(async ({
    name,
    email,
    phone,
    syncProfile = true,
  }: {
    name?: string;
    email?: string;
    phone?: string;
    syncProfile?: boolean;
  }): Promise<boolean> => {
    const cleanPhone = phone?.trim()
      ? (normalizeOrderPhone(phone.trim()) ?? phone.trim())
      : "";
    const cleanEmail = email?.trim().toLowerCase() ?? "";
    const cleanName = name?.trim() ?? "";

    saveClientInfo({
      ...(cleanName ? { name: cleanName } : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(cleanPhone ? { phone: cleanPhone, dialCode: splitPhone(cleanPhone).dial } : {}),
    });

    if (!authenticated || !syncProfile || !cleanPhone) return true;
    if (cleanPhone === accountPhone && (!cleanName || cleanName === accountName)) {
      return true;
    }

    setProfileSaving(true);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: cleanPhone,
          ...(cleanName && !accountName ? { name: cleanName } : {}),
        }),
      });
      if (!res.ok) return false;
      setProfilePhone(cleanPhone);
      if (cleanName && !accountName) setProfileName(cleanName);
      await update({
        phone: cleanPhone,
        ...(cleanName && !accountName ? { name: cleanName } : {}),
      }).catch(() => undefined);
      return true;
    } catch {
      return false;
    } finally {
      setProfileSaving(false);
    }
  }, [accountName, accountPhone, authenticated, update]);

  return {
    authenticated,
    sessionUserId,
    accountName,
    accountEmail,
    accountPhone,
    accountDial: parts.dial,
    accountLocalPhone: parts.local,
    profileSaving,
    persistContact,
  };
}
