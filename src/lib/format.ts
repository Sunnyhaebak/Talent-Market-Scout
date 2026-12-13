import type { MarketBrief, SupportedCurrency } from "../types";

export const CURRENCY_OPTIONS: Array<{
  value: SupportedCurrency;
  label: string;
  symbol: string;
}> = [
  { value: "USD", label: "USD ($)", symbol: "$" },
  { value: "INR", label: "INR (₹)", symbol: "₹" },
  { value: "EUR", label: "EUR (€)", symbol: "€" },
  { value: "GBP", label: "GBP (£)", symbol: "£" },
  { value: "CAD", label: "CAD (CA$)", symbol: "CA$" },
  { value: "AUD", label: "AUD (A$)", symbol: "A$" },
];

export function formatMoney(
  amount: number | null,
  currency: SupportedCurrency
): string {
  if (amount == null) return "Not disclosed";
  const sym =
    CURRENCY_OPTIONS.find((c) => c.value === currency)?.symbol ?? `${currency} `;
  if (currency === "INR") {
    return `${sym}${(amount / 100_000).toFixed(1)} LPA`;
  }
  return `${sym}${amount.toLocaleString("en-US")}`;
}

export function formatMiddle50Band(
  metrics: MarketBrief["metrics"],
  currency: SupportedCurrency
): string {
  if (metrics.disclosedPayCount === 1 && metrics.middle50Min != null) {
    return `~${formatMoney(metrics.middle50Min, currency)} (1 point)`;
  }
  if (metrics.middle50Min != null && metrics.middle50Max != null) {
    return `${formatMoney(metrics.middle50Min, currency)} – ${formatMoney(
      metrics.middle50Max,
      currency
    )}`;
  }
  return "Insufficient data";
}
