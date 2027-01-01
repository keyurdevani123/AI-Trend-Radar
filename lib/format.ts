import type { PricingEvidence, PricingModel } from "./catalog.ts";

export const PRICING_LABELS: Record<PricingModel, string> = {
  free: "Free",
  freemium: "Freemium",
  paid: "Paid",
  usage_based: "Usage-based",
  contact_sales: "Contact sales",
};

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const formatCount = (value: number) => compact.format(value);
export const formatNumber = (value: number) => value.toLocaleString("en-IN");
export const formatGain = (value: number) => `${value > 0 ? "+" : ""}${formatNumber(value)}`;

export const formatPercent = (value: number) =>
  `+${new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: value < 0.1 ? 1 : 0 }).format(value)}`;

export function formatPrice(pricing: PricingEvidence): string {
  if (pricing.amount === null || !pricing.currency) return pricing.label;
  const amount = new Intl.NumberFormat("en-IN", {
    style: "currency", currency: pricing.currency, maximumFractionDigits: 2,
  }).format(pricing.amount);
  const period = pricing.period === "one_time" ? " once" : pricing.period ? `/${pricing.period}` : "";
  return `${pricing.label} · ${amount}${period}`;
}
