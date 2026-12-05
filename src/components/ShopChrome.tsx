"use client";

import { usePathname } from "next/navigation";

export default function ShopChrome({
  header,
  extras,
  footer,
  children,
}: {
  header: React.ReactNode;
  extras: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) {
    return <div className="min-h-screen bg-[#070707]">{children}</div>;
  }

  return (
    <>
      <div className="sticky top-0 z-50">{header}</div>
      <main className="flex-1 pb-[72px] sm:pb-0">{children}</main>
      {extras}
      {footer}
    </>
  );
}
