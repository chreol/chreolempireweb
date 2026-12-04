"use client";

import { useState } from "react";
import Image from "next/image";

const LOGO_SRC = "/logo.png";

export default function BrandLogo({
  size,
  className = "",
  alt = "CHREOL EMPIRE",
}: {
  size: number;
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-[var(--gold)] font-black text-black ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.28)) }}
        aria-label={alt}
      >
        CE
      </span>
    );
  }

  return (
    <Image
      src={LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      sizes={`${size}px`}
      className={className}
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}
