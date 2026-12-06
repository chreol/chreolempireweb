type GaItem = {
  item_id?: string;
  item_name: string;
  price: number;
  quantity: number;
};

export function trackGa(
  name: "add_to_cart" | "begin_checkout" | "purchase",
  params: { currency: "XAF"; value: number; transaction_id?: string; items: GaItem[] },
) {
  if (typeof window === "undefined") return;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== "function") return;
  gtag("event", name, params);
}
