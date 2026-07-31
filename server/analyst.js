/**
 * Illustrative analyst-desk content for educational / advisory-style UI.
 * Not live brokerage signals. Not SEBI-registered advice.
 * Refresh periodically with research; swap for a real research feed when available.
 */

const DISCLAIMER =
  "Educational market analysis for informational purposes only. Not investment advice, " +
  "not a research report under SEBI regulations, and not an offer to buy or sell securities. " +
  "Past performance does not guarantee future results. Options involve substantial risk of loss " +
  "and are not suitable for all investors. Markets can gap overnight; position sizing and stop " +
  "discipline matter. Consult a SEBI-registered investment adviser / your broker before acting. " +
  "This app does not claim SEBI registration.";

/** @typedef {"low"|"medium"|"high"} RiskLevel */
/** @typedef {"bullish"|"bearish"|"neutral"|"educational"} Bias */

/**
 * @returns {{
 *   asOf: string,
 *   marketRegime: string,
 *   bias: Bias,
 *   biasNote: string,
 *   disclaimer: string,
 *   tips: object[],
 *   trading: object[],
 *   investing: object[],
 *   options: object[],
 * }}
 */
export function getAnalystDesk() {
  const now = new Date();
  const asOf = now.toISOString().slice(0, 10);
  return {
    asOf,
    generatedAt: now.toISOString(),
    marketRegime: "Range-to-mildly bullish · watch FII flows & RBI / global cues",
    bias: "neutral",
    biasNote:
      "Illustrative desk view: prefer defined-risk trades near support/resistance; " +
      "size smaller into event weeks (RBI, US data, index expiry).",
    disclaimer: DISCLAIMER,
    tips: [
      {
        id: "tip-rbi-event",
        category: "Risk management",
        title: "Size down into known event risk",
        body:
          "Before RBI policy, heavy US data, or monthly expiry, cut overnight size. " +
          "Gap risk on Nifty / Bank Nifty often exceeds a tight stop. Prefer defined-risk options " +
          "or wait for the post-event range to form.",
        tags: ["Nifty", "Bank Nifty", "Events"],
        difficulty: "beginner",
      },
      {
        id: "tip-sector-rel",
        category: "Relative strength",
        title: "Trade leaders, not laggards — in the same theme",
        body:
          "If Banking or IT is leading on the sector heatmap, favour names holding above " +
          "recent swing lows with volume confirmation. Avoid catching falling knives in the " +
          "same sector unless you have a clear mean-reversion plan and risk defined.",
        tags: ["Sectors", "Momentum"],
        difficulty: "intermediate",
      },
      {
        id: "tip-fii-dii",
        category: "Flows",
        title: "Align short-term bias with persistent FII / DII flow",
        body:
          "Multi-day FII selling with DII buying often means choppy indices — favour mean-reversion " +
          "intraday and avoid aggressive breakouts. Sustained FII buying into strength supports " +
          "swing longs in quality large-caps.",
        tags: ["Flows", "Indices"],
        difficulty: "intermediate",
      },
      {
        id: "tip-options-iv",
        category: "Options education",
        title: "High IV → prefer selling premium (defined risk); low IV → buy premium",
        body:
          "When India VIX / option IVs are elevated (events, sharp selloffs), short-dated credit " +
          "spreads can be more favourable than naked long options. In quiet, low-IV regimes, " +
          "debit spreads or long calls/puts need a clear catalyst — otherwise theta hurts.",
        tags: ["IV", "VIX", "Options"],
        difficulty: "advanced",
      },
      {
        id: "tip-position",
        category: "Process",
        title: "Write the invalidation before the entry",
        body:
          "Every idea needs: thesis, entry zone, invalidation (stop or structure break), and " +
          "time stop. If price hits your invalidation, exit — do not average without a new thesis. " +
          "Use the conviction checklist on this dashboard before scaling risk.",
        tags: ["Process", "Stops"],
        difficulty: "beginner",
      },
    ],
    trading: [
      {
        id: "tr-nifty-swing",
        symbol: "NIFTY 50",
        action: "Watch / Buy dips",
        horizon: "short",
        horizonLabel: "3–10 sessions",
        risk: "medium",
        bias: "bullish",
        entry: "Buy near prior session VWAP / support zone on pullbacks; avoid chasing green candles.",
        stop: "Close below last swing low or structured % risk from entry (illustrative).",
        target: "Prior swing high / measured move into resistance; trail if momentum holds.",
        rationale:
          "Index often respects short-term support in constructive regimes. Prefer confirmation " +
          "(higher low + sector breadth) over blind dip-buying.",
        catalysts: ["Global risk appetite", "Domestic flows"],
        invalidation: "Breakdown of recent range with rising volume.",
      },
      {
        id: "tr-bn-range",
        symbol: "BANK NIFTY",
        action: "Range fade",
        horizon: "short",
        horizonLabel: "1–5 sessions",
        risk: "high",
        bias: "neutral",
        entry: "Fade extremes of a well-defined range with tight risk; skip if range expands violently.",
        stop: "Outside the range extreme + buffer.",
        target: "Mid-range to opposite extreme.",
        rationale:
          "Bank Nifty often mean-reverts inside ranges between large-bank earnings / RBI cues. " +
          "High beta — keep size small.",
        catalysts: ["Private bank price action", "Rate expectations"],
        invalidation: "Clean breakout/breakdown with follow-through.",
      },
      {
        id: "tr-reliance",
        symbol: "RELIANCE",
        action: "Swing long on strength",
        horizon: "medium",
        horizonLabel: "2–6 weeks",
        risk: "medium",
        bias: "bullish",
        entry: "Pullback to rising 20–50 DMA confluence or breakout retest (illustrative levels).",
        stop: "Below swing low / DMA confluence.",
        target: "Prior resistance → measured extension; book partials.",
        rationale:
          "Large-cap energy / retail / digital conglomerate often leads when domestic risk-on " +
          "returns. Confirm with relative strength vs Nifty.",
        catalysts: ["Oil/energy complex", "Retail & Jio narrative"],
        invalidation: "Loss of relative strength + breakdown of rising structure.",
      },
      {
        id: "tr-hdfc",
        symbol: "HDFCBANK",
        action: "Buy quality dips",
        horizon: "medium",
        horizonLabel: "2–8 weeks",
        risk: "medium",
        bias: "bullish",
        entry: "Accumulate near support after sector outperformance pauses.",
        stop: "Below key swing support.",
        target: "Reclaim of recent highs; scale out into strength.",
        rationale:
          "Private bank leaders often recover with credit-growth optimism. Prefer confirmation " +
          "from Banking sector heatmap.",
        catalysts: ["Credit growth", "Asset quality commentary"],
        invalidation: "Sector leadership fails with broader financials weakening.",
      },
      {
        id: "tr-infy",
        symbol: "INFY",
        action: "Cautious swing",
        horizon: "medium",
        horizonLabel: "2–6 weeks",
        risk: "medium",
        bias: "neutral",
        entry: "Only on IT sector relative strength + bounce from support; skip weak guidance weeks.",
        stop: "Below recent swing low.",
        target: "Range high / prior supply zone.",
        rationale:
          "IT is sensitive to USD and US demand. Trade when sector heatmap and currency backdrop align.",
        catalysts: ["USD/INR", "US tech spending"],
        invalidation: "Guidance miss / sector underperformance vs Nifty.",
      },
    ],
    investing: [
      {
        id: "inv-hdfc",
        symbol: "HDFCBANK",
        theme: "Private banking / financialization",
        horizon: "long",
        horizonLabel: "12–36 months",
        risk: "medium",
        stance: "Accumulate on weakness",
        thesis:
          "Structural credit growth and franchise quality remain core India themes. Prefer staggered " +
          "buying on drawdowns rather than lump-sum at highs. Revisit after quarterly results.",
        fundamentalsFocus: ["ROE trajectory", "NIM / credit cost", "Deposit franchise"],
        risks: ["Regulatory changes", "Credit cycle downturn", "Valuation re-rating risk"],
        allocationNote: "Core large-cap sleeve — size to risk tolerance, not conviction alone.",
      },
      {
        id: "inv-tcs",
        symbol: "TCS",
        theme: "IT services / digital transformation",
        horizon: "long",
        horizonLabel: "12–36 months",
        risk: "medium",
        stance: "Hold / accumulate selectively",
        thesis:
          "Cash-generative IT majors can compound via dividends and buybacks, but near-term growth " +
          "depends on US/Europe demand. Use dips when PEG and sector relative strength look reasonable.",
        fundamentalsFocus: ["Deal wins", "Margins", "FCF & capital return"],
        risks: ["Currency", "Wage inflation", "Client budget cuts"],
        allocationNote: "Satellite within diversified equity — avoid over-concentration in one IT name.",
      },
      {
        id: "inv-reliance",
        symbol: "RELIANCE",
        theme: "Energy transition + consumer digital",
        horizon: "long",
        horizonLabel: "24–48 months",
        risk: "medium",
        stance: "Core hold with periodic review",
        thesis:
          "Conglomerate exposure to energy, retail, and digital. Suitable as a diversified India " +
          "large-cap holding if you accept cyclical energy swings. Reassess on major capex / demerger news.",
        fundamentalsFocus: ["Retail growth", "Energy margins", "Balance sheet & capex"],
        risks: ["Commodity prices", "Execution on new energy", "Regulatory"],
        allocationNote: "Often a portfolio anchor — still size for volatility.",
      },
      {
        id: "inv-itc",
        symbol: "ITC",
        theme: "FMCG + dividend / defensive cash flows",
        horizon: "long",
        horizonLabel: "12–36 months",
        risk: "low",
        stance: "Defensive accumulate",
        thesis:
          "Defensive cash flows and dividend culture can cushion drawdowns in risk-off phases. " +
          "Growth depends on FMCG mix shift; cigarettes remain a policy/ESG overhang to monitor.",
        fundamentalsFocus: ["FMCG growth", "Dividend sustainability", "Margin mix"],
        risks: ["Regulatory / tax on tobacco", "FMCG competition"],
        allocationNote: "Income / defensive sleeve — not a high-growth substitute.",
      },
      {
        id: "inv-lt",
        symbol: "LT",
        theme: "Infra / capex cycle",
        horizon: "long",
        horizonLabel: "24–48 months",
        risk: "high",
        stance: "Thematic satellite",
        thesis:
          "Domestic capex and infra pipelines can support order books over multi-year horizons. " +
          "Cyclical — prefer staggered entries and watch working capital / leverage.",
        fundamentalsFocus: ["Order book", "Execution & margins", "Leverage"],
        risks: ["Project delays", "Commodity costs", "High valuation periods"],
        allocationNote: "Satellite theme — keep smaller than core financials/IT.",
      },
    ],
    options: [
      {
        id: "opt-nifty-bcc",
        underlying: "NIFTY",
        strategy: "Bull call debit spread",
        structure:
          "Buy ATM / slightly OTM call · sell higher OTM call (same expiry). Defined risk = net debit.",
        regime: "Mildly bullish · moderate IV",
        risk: "medium",
        horizon: "short",
        horizonLabel: "Weekly / near monthly",
        ivNote:
          "Prefer when IV is not extreme; debit spreads suffer less from IV crush than naked longs " +
          "if the move is orderly.",
        rationale:
          "Express upside on Nifty with capped risk into a known resistance zone. Avoid initiating " +
          "into binary events without reducing size.",
        maxLoss: "Limited to net premium paid (illustrative).",
        maxGain: "Limited to strike width minus net debit.",
        management:
          "Take profits at 50–70% of max gain; exit if thesis breaks or theta decays without move.",
      },
      {
        id: "opt-bn-ic",
        underlying: "BANK NIFTY",
        strategy: "Iron condor (defined risk)",
        structure:
          "Sell OTM put spread + sell OTM call spread (same expiry). Wings define max loss.",
        regime: "Range-bound · elevated IV preferred",
        risk: "high",
        horizon: "short",
        horizonLabel: "Weekly to monthly",
        ivNote:
          "Credit strategies benefit when IV is rich and expected move is contained. " +
          "Shrink size into expiry week — gamma risk rises.",
        rationale:
          "Harvest premium when Bank Nifty is oscillating inside a well-defined range. " +
          "Not suitable in trending breakouts.",
        maxLoss: "Width of tested wing minus net credit (illustrative).",
        maxGain: "Net credit received if price stays between short strikes.",
        management:
          "Adjust or exit early if price approaches short strike; never convert to undefined risk.",
      },
      {
        id: "opt-rel-cc",
        underlying: "RELIANCE",
        strategy: "Covered call",
        structure:
          "Long stock (or existing holding) + sell OTM call against it. Income overlay, caps upside.",
        regime: "Neutral to mildly bullish · stock already owned",
        risk: "medium",
        horizon: "medium",
        horizonLabel: "Monthly expiry cycle",
        ivNote: "Richer call premium when IV is elevated; avoid selling calls into strong breakout setups.",
        rationale:
          "Generate yield on a core holding you are willing to sell at the short-call strike. " +
          "Does not protect against large downside — consider a protective put if needed.",
        maxLoss: "Stock downside (minus premium) — substantial if unprotected.",
        maxGain: "Premium + appreciation up to short call strike.",
        management: "Roll or close if stock surges through strike and you want to keep the shares.",
      },
      {
        id: "opt-hdfc-put-spread",
        underlying: "HDFCBANK",
        strategy: "Bull put credit spread",
        structure: "Sell OTM put · buy further OTM put (same expiry). Defined risk credit trade.",
        regime: "Bullish / support held · IV supportive",
        risk: "medium",
        horizon: "short",
        horizonLabel: "2–4 weeks",
        ivNote: "Prefer selling premium when IV rank is elevated and support is clear.",
        rationale:
          "Express a bullish-to-neutral view with defined risk below support. " +
          "Avoid naked short puts — use the long put wing.",
        maxLoss: "Strike width − net credit.",
        maxGain: "Net credit if spot stays above short put.",
        management: "Close at 50% credit or defend/exit if support breaks.",
      },
    ],
  };
}
