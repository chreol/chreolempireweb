"use client";

import { useState } from "react";
import { track } from "@vercel/analytics";
import { ChevronDown, Folder, FolderOpen } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export interface FAQItem { q: string; a: string }

export default function FAQ({ items, title }: { items: FAQItem[]; title?: string }) {
  const [folderOpen, setFolderOpen] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const { t } = useLanguage();
  const heading = title ?? t("common.faq_title");

  return (
    <section className="mt-4 mb-4">
      <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
        <button
          type="button"
          onClick={() => setFolderOpen((v) => !v)}
          aria-expanded={folderOpen}
          className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.03] active:scale-[0.99]"
          style={{ background: "var(--bg-card)", borderBottom: folderOpen ? "1px solid var(--border)" : "none" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              style={{ background: "rgba(201,168,76,0.14)", color: "var(--gold)" }}
            >
              {folderOpen ? <FolderOpen size={16} /> : <Folder size={16} />}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-white truncate">{heading}</h2>
              <p className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
                {items.length} {t("faq.questions_unit")} · {folderOpen ? t("guide.click_close") : t("guide.click_read")}
              </p>
            </div>
          </div>
          <ChevronDown
            size={18}
            className="shrink-0 transition-transform duration-200"
            style={{ color: "var(--gold)", transform: folderOpen ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        </button>

        {folderOpen && (
          <div className="p-4 flex flex-col gap-2" style={{ background: "var(--bg-elevated)" }}>
            {items.map((item, i) => {
              const isOpen = open === i;
              return (
                <div
                  key={i}
                  className="rounded-2xl overflow-hidden transition-colors duration-150"
                  style={{ border: `1px solid ${isOpen ? "var(--border-strong)" : "var(--border)"}` }}
                >
                  <button
                    type="button"
                    onClick={() => { if (!isOpen) track("faq_open", { question: item.q.slice(0, 60) }); setOpen(isOpen ? null : i); }}
                    className="w-full flex items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors duration-150"
                    style={{ background: isOpen ? "var(--gold-dim)" : "var(--bg-card)" }}
                  >
                    <span className="text-sm font-bold leading-snug" style={{ color: isOpen ? "var(--gold)" : "var(--text-primary)" }}>
                      {item.q}
                    </span>
                    <span
                      className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-base font-black transition-transform duration-200"
                      style={{
                        background: isOpen ? "var(--gold)" : "var(--bg-elevated)",
                        color: isOpen ? "#0A0A0A" : "var(--text-muted)",
                        transform: isOpen ? "rotate(45deg)" : "none",
                      }}
                    >
                      +
                    </span>
                  </button>

                  {isOpen && (
                    <div
                      className="px-4 py-3.5"
                      style={{ background: "var(--bg-elevated)", borderTop: "1px solid var(--border)" }}
                    >
                      <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                        {item.a}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
