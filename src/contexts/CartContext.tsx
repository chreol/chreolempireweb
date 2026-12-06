"use client";

import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { track } from "@vercel/analytics";
import { cartUnitPrice } from "@/config/promoConfig";
import { trackGa } from "@/lib/ga";

export interface CartItem {
  id: string;
  cardName: string;
  amount: string;
  price: number;
  qty: number;
  type?: "buy" | "sell";
  details?: string;
  /** Id catalogue (psn, itunes…). Présent seulement pour une ligne promo. */
  productId?: string;
  /** true uniquement si l'article a été ajouté depuis /promo. */
  isPromo?: boolean;
  /** Prix réduit calculé à l'ajout. Le total affiché est recalculé, pas lu tel quel. */
  promoPrice?: number;
}

interface CartCtx {
  items: CartItem[];
  count: number;
  total: number;
  addItem: (item: Omit<CartItem, "qty">) => void;
  removeItem: (id: string) => void;
  adjustQty: (id: string, delta: number) => void;
  clearCart: () => void;
}

const Ctx = createContext<CartCtx | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const initialized = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("chreol_cart");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restauration du panier depuis localStorage
      if (saved) setItems(JSON.parse(saved));
    } catch { /* ignore */ }
    initialized.current = true;
  }, []);

  useEffect(() => {
    if (!initialized.current) return;
    localStorage.setItem("chreol_cart", JSON.stringify(items));
  }, [items]);

  const addItem = useCallback((item: Omit<CartItem, "qty">) => {
    track("cart_add", { service: item.cardName, price: item.price });
    trackGa("add_to_cart", {
      currency: "XAF",
      value: item.price,
      items: [{ item_id: item.id, item_name: `${item.cardName} ${item.amount}`.trim(), price: item.price, quantity: 1 }],
    });
    setItems(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        return prev.map(i => i.id === item.id ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { ...item, qty: 1 }];
    });
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
  }, []);

  const adjustQty = useCallback((id: string, delta: number) => {
    setItems(prev =>
      prev
        .map(i => i.id === id ? { ...i, qty: i.qty + delta } : i)
        .filter(i => i.qty > 0),
    );
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const count = items.reduce((s, i) => s + i.qty, 0);
  const total = items.reduce((s, i) => s + cartUnitPrice(i) * i.qty, 0);

  return (
    <Ctx.Provider value={{ items, count, total, addItem, removeItem, adjustQty, clearCart }}>
      {children}
    </Ctx.Provider>
  );
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart outside CartProvider");
  return ctx;
}
