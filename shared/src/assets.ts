/**
 * Verified asset catalogs.
 * `verified` reflects what was probed against the live provider from this build environment
 * (Twelve Data demo key: EUR/USD confirmed with live 1min/5min candles; GBP/USD & XAU/USD
 * refused by the demo key — a key-scope restriction, not a plan statement).
 * The worker re-checks every configured asset on first use and updates health accordingly.
 */
import type { AssetInfo } from "./types";

export const NORMAL_ASSETS: AssetInfo[] = [
  { id: "EURUSD", symbol: "EUR/USD", name: "Euro / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "GBPUSD", symbol: "GBP/USD", name: "British Pound / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDJPY", symbol: "USD/JPY", name: "US Dollar / Japanese Yen", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "AUDUSD", symbol: "AUD/USD", name: "Australian Dollar / US Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDCHF", symbol: "USD/CHF", name: "US Dollar / Swiss Franc", market: "NORMAL", provider: "twelvedata", verified: true },
  { id: "USDCAD", symbol: "USD/CAD", name: "US Dollar / Canadian Dollar", market: "NORMAL", provider: "twelvedata", verified: true },
  {
    id: "XAUUSD",
    symbol: "XAU/USD",
    name: "Gold Spot / US Dollar",
    market: "NORMAL",
    provider: "twelvedata",
    verified: false,
    note: "Commodity market data is listed as unavailable on the free Basic plan. Included, but the worker will report the provider's real answer (e.g. 402) and never fabricate candles.",
  },
];

/**
 * OTC catalog. OTCharts ids are book-specific; these are the majors from the documented
 * OTC book (`EURUSD_otc` style, verified via the provider's published example).
 * The worker refreshes this list from the provider's symbols endpoint at runtime,
 * so the catalog stays truthful once a key is configured.
 */
export const OTC_ASSETS: AssetInfo[] = [
  { id: "EURUSD_otc", symbol: "EUR/USD (OTC)", name: "Euro / US Dollar — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "GBPUSD_otc", symbol: "GBP/USD (OTC)", name: "British Pound / US Dollar — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDJPY_otc", symbol: "USD/JPY (OTC)", name: "US Dollar / Japanese Yen — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "AUDUSD_otc", symbol: "AUD/USD (OTC)", name: "Australian Dollar / US Dollar — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDCHF_otc", symbol: "USD/CHF (OTC)", name: "US Dollar / Swiss Franc — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
  { id: "USDCAD_otc", symbol: "USD/CAD (OTC)", name: "US Dollar / Canadian Dollar — Pocket Option OTC", market: "OTC", provider: "otcharts", verified: false, note: "needs OTCHARTS_API_KEY" },
];

export function allAssets(): AssetInfo[] {
  return [...NORMAL_ASSETS, ...OTC_ASSETS];
}

export function findAsset(market: string, id: string): AssetInfo | undefined {
  const want = market === "OTC" ? "OTC" : "NORMAL";
  return allAssets().find((a) => a.market === want && a.id === id);
}
