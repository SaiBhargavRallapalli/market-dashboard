/** NSE index / sector instrument tokens for Shoonya (exchange|token). */
export const INDICES = [
  { sym: "NIFTY 50", exch: "NSE", token: "26000" },
  { sym: "SENSEX", exch: "BSE", token: "1" },
  { sym: "BANK NIFTY", exch: "NSE", token: "26009" },
];

/** Dashboard sector label → Nifty sector index token on NSE. */
export const SECTOR_INDICES = {
  IT: { exch: "NSE", token: "26008", label: "IT" },
  Banking: { exch: "NSE", token: "26012", label: "Banking" },
  Energy: { exch: "NSE", token: "26023", label: "Energy" },
  Auto: { exch: "NSE", token: "26029", label: "Auto" },
  Pharma: { exch: "NSE", token: "26018", label: "Pharma" },
  FMCG: { exch: "NSE", token: "26021", label: "FMCG" },
  Metal: { exch: "NSE", token: "26030", label: "Metal" },
  Realty: { exch: "NSE", token: "26020", label: "Realty" },
};

export function instrumentKey(exch, token) {
  return `${exch}|${token}`;
}

export function parseInstrumentKey(key) {
  const [exch, token] = key.split("|");
  return { exch, token };
}
