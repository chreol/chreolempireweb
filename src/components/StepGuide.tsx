"use client";

import { useState } from "react";
import { ChevronDown, Folder, FolderOpen } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface Step {
  icon: string;
  title: string;
  description: string;
  tip?: string;
}

interface StepGuideProps {
  title?: string;
  steps: Step[];
}

export default function StepGuide({ title, steps }: StepGuideProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const heading = title ?? t("guide.default_title");
  return (
    <div className="rounded-2xl overflow-hidden mt-8 mb-4" style={{ border: "1px solid var(--border)" }}>
      {/* Header folder toggle */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-12 px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors hover:bg-white/[0.03] active:scale-[0.99]"
        style={{ background: "var(--bg-card)", borderBottom: open ? "1px solid var(--border)" : "none" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            style={{ background: "rgba(201,168,76,0.14)", color: "var(--gold)" }}
          >
            {open ? <FolderOpen size={16} /> : <Folder size={16} />}
          </span>
          <div className="min-w-0">
            <p className="font-black text-white text-sm truncate">{heading}</p>
            <p className="text-[11px] tabular-nums" style={{ color: "var(--text-muted)" }}>
              {steps.length} {t("guide.steps_unit")} · {open ? t("guide.click_close") : t("guide.click_read")}
            </p>
          </div>
        </div>
        <ChevronDown
          size={18}
          className="shrink-0 transition-transform duration-200"
          style={{ color: "var(--gold)", transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
        />
      </button>

      {/* Steps */}
      {open && (
        <div className="divide-y" style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}>
          {steps.map((step, i) => (
            <div key={i} className="flex gap-4 px-5 py-4">
              {/* Number + icon */}
              <div className="flex flex-col items-center shrink-0">
                <div className="w-8 h-8 rounded-full flex items-center justify-center font-black text-sm"
                  style={{ background: i === steps.length - 1 ? "#10B981" : "var(--gold)", color: "#0A0A0A" }}>
                  {i + 1}
                </div>
                {i < steps.length - 1 && (
                  <div className="w-0.5 flex-1 mt-2" style={{ background: "var(--border)", minHeight: 16 }} />
                )}
              </div>
              {/* Content */}
              <div className="pb-2 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg">{step.icon}</span>
                  <p className="font-black text-white text-sm">{step.title}</p>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {step.description}
                </p>
                {step.tip && (
                  <p className="text-xs mt-1.5 px-2 py-1 rounded-lg inline-block font-semibold"
                    style={{ background: "var(--gold-dim)", color: "var(--gold)" }}>
                    💡 {step.tip}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
