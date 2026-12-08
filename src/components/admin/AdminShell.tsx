"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PasswordModal from "@/components/admin/PasswordModal";

type NavItem = { href: string; key: string; label: string };
type NavGroup = { label: string; items: NavItem[] };

const GROUPS: NavGroup[] = [
  {
    label: "Aujourd'hui",
    items: [
      { href: "/admin", key: "orders", label: "Commandes" },
      { href: "/admin/clients", key: "clients", label: "Clients" },
      { href: "/admin/users", key: "users", label: "Inscrits" },
    ],
  },
  {
    label: "Boutique",
    items: [
      { href: "/admin/catalogue", key: "catalogue", label: "Catalogue" },
      { href: "/admin/stock", key: "stock", label: "Stock codes" },
      { href: "/admin?section=offers", key: "offers", label: "Offres" },
      { href: "/admin?section=promo", key: "promo", label: "Codes promo" },
    ],
  },
  {
    label: "Messages",
    items: [
      { href: "/admin?section=campaign", key: "campaign", label: "Email et WhatsApp" },
    ],
  },
  {
    label: "Pilotage",
    items: [
      { href: "/admin/finances", key: "finances", label: "Finances" },
      { href: "/admin/rentabilite", key: "rentabilite", label: "Rentabilité" },
      { href: "/admin?section=report", key: "report", label: "Exports" },
      { href: "/admin?section=analytics", key: "analytics", label: "Statistiques" },
    ],
  },
];

export default function AdminShell({
  children,
  subscriberCount,
}: {
  children: React.ReactNode;
  subscriberCount?: number | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const section = searchParams.get("section");
  const [passwordOpen, setPasswordOpen] = useState(false);

  function active(key: string) {
    if (key === "users") return pathname.startsWith("/admin/users");
    if (key === "clients") return pathname.startsWith("/admin/clients");
    if (key === "catalogue") return pathname.startsWith("/admin/catalogue");
    if (key === "stock") return pathname.startsWith("/admin/stock");
    if (key === "finances") return pathname.startsWith("/admin/finances");
    if (key === "rentabilite") return pathname.startsWith("/admin/rentabilite");
    if (pathname.startsWith("/admin/users") || pathname.startsWith("/admin/clients") || pathname.startsWith("/admin/catalogue") || pathname.startsWith("/admin/stock") || pathname.startsWith("/admin/finances") || pathname.startsWith("/admin/rentabilite")) return false;
    if (key === "orders") return !section || section === "orders";
    return section === key;
  }

  async function logout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    router.push("/admin/login");
  }

  const links = GROUPS.flatMap(group => group.items);

  return (
    <div className="min-h-screen bg-[#070707] text-white lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside
        className="hidden lg:flex lg:min-h-screen lg:flex-col lg:px-3 lg:py-5"
        style={{ background: "#0C0C0C", boxShadow: "1px 0 0 rgba(201,168,76,0.18)" }}
      >
        <div className="px-3 pb-6">
          <p className="text-balance text-lg font-black tracking-tight">
            <span style={{ color: "var(--gold)" }}>Chreol</span> Empire
          </p>
          <p className="mt-1 text-xs text-white/50">Gestion boutique</p>
          {typeof subscriberCount === "number" && (
            <p className="mt-3 text-xs font-bold tabular-nums text-[var(--gold)]">{subscriberCount} inscrits</p>
          )}
        </div>
        <nav className="flex flex-1 flex-col gap-5">
          {GROUPS.map(group => (
            <div key={group.label}>
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{group.label}</p>
              <div className="flex flex-col gap-1">
                {group.items.map(item => {
                  const on = active(item.key);
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      className="flex min-h-10 items-center rounded-xl px-3 text-sm font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                      style={{
                        background: on ? "rgba(201,168,76,0.14)" : "transparent",
                        color: on ? "var(--gold)" : "rgba(255,255,255,0.72)",
                        boxShadow: on ? "inset 2px 0 0 var(--gold)" : "none",
                      }}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-6 flex flex-col gap-2 px-1">
          <button
            type="button"
            onClick={() => setPasswordOpen(true)}
            className="min-h-10 rounded-xl px-3 text-left text-xs font-bold text-[var(--gold)] transition-transform duration-150 ease-out active:scale-[0.96]"
          >
            Mot de passe
          </button>
          <button
            type="button"
            onClick={logout}
            className="min-h-10 rounded-xl px-3 text-left text-xs font-bold text-white/60 transition-transform duration-150 ease-out active:scale-[0.96]"
          >
            Déconnexion
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="sticky top-0 z-20 border-b border-white/10 bg-[#070707]/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-black">
              <span style={{ color: "var(--gold)" }}>Chreol</span> Empire
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPasswordOpen(true)}
                className="min-h-10 rounded-xl px-3 text-xs font-bold text-[var(--gold)] transition-transform duration-150 ease-out active:scale-[0.96]"
              >
                Mot de passe
              </button>
              <button
                type="button"
                onClick={logout}
                className="min-h-10 rounded-xl px-3 text-xs font-bold text-white/70 transition-transform duration-150 ease-out active:scale-[0.96]"
              >
                Sortir
              </button>
            </div>
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {links.map(item => {
              const on = active(item.key);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-xs font-bold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96]"
                  style={{
                    background: on ? "var(--gold)" : "#141414",
                    color: on ? "#0A0A0A" : "rgba(255,255,255,0.75)",
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
      </div>
      {passwordOpen && <PasswordModal onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}
