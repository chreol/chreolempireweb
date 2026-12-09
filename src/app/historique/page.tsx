"use client";

import Link from "next/link";
import { useHistory } from "@/contexts/HistoryContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { IwopayStatusList } from "@/components/IwopayStatusCard";
import OrderHistoryList, { useClientOrders } from "@/components/OrderHistoryList";

export default function HistoriquePage() {
  const { clearHistory } = useHistory();
  const { t } = useLanguage();
  const { orders } = useClientOrders();

  return (
    <div className="max-w-2xl lg:max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: "var(--text-muted)" }}>
        <Link href="/" className="hover:text-white transition-colors">Accueil</Link>
        <span>›</span>
        <span style={{ color: "var(--gold)" }}>Historique</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-black text-white">{t("history.title")}</h1>
          {orders.length > 0 && (
            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
              {orders.length} {orders.length > 1 ? t("history.tx.p") : t("history.tx.s")}
            </p>
          )}
        </div>
        {orders.length > 0 && (
          <button
            onClick={() => {
              if (confirm(t("history.confirm"))) clearHistory();
            }}
            className="text-xs px-4 py-2 rounded-full transition-colors hover:text-white"
            style={{ color: "var(--text-muted)", border: "1px solid var(--border)" }}
          >
            {t("history.clear")}
          </button>
        )}
      </div>

      <IwopayStatusList />
      <OrderHistoryList />
    </div>
  );
}
