// Where the news comes from. Edit this file to add or remove topics/sources.
//
// type "gnews": a Google News search (aggregates many publishers). Only items whose
//               publisher is on TRUSTED_DOMAINS are kept, unless trustedOnly is false.
// type "rss":   a publisher's own RSS feed, optionally filtered by keywords.

const gnews = (q, { lang = "en", days = 2 } = {}) => {
  const loc = lang === "lv" ? "hl=lv&gl=LV&ceid=LV:lv" : "hl=en-US&gl=US&ceid=US:en";
  return `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${days}d`)}&${loc}`;
};

// Publishers we consider reliable. Matched against the end of the publisher's domain.
export const TRUSTED_DOMAINS = [
  // Global news & business
  "reuters.com", "bloomberg.com", "ft.com", "wsj.com", "apnews.com", "bbc.com", "bbc.co.uk",
  "cnbc.com", "economist.com", "nytimes.com", "theguardian.com", "politico.eu", "politico.com",
  "barrons.com", "marketwatch.com", "forbes.com", "fortune.com", "axios.com", "euronews.com",
  "dw.com", "france24.com", "aljazeera.com", "nikkei.com", "asia.nikkei.com", "spglobal.com",
  // Energy & commodities trade press
  "argusmedia.com", "upstreamonline.com", "tradewindsnews.com", "energyintel.com",
  "hellenicshippingnews.com", "lloydslist.com", "rigzone.com", "offshore-energy.biz",
  "naturalgasintel.com", "iea.org", "eia.gov", "opec.org", "commodity-trading-week.com",
  "gtreview.com", "swissinfo.ch", "lemonde.fr", "letemps.ch",
  // Baltics / Latvia
  "lsm.lv", "eng.lsm.lv", "delfi.lv", "rus.delfi.lv", "tvnet.lv", "diena.lv", "db.lv",
  "la.lv", "nra.lv", "rebaltica.lv", "irir.lv", "baltictimes.com", "leta.lv", "lvportals.lv",
  "err.ee", "lrt.lt", "bnn-news.com", "kp.gov.lv", "knab.gov.lv",
  // Crypto
  "coindesk.com", "theblock.co", "decrypt.co", "blockworks.co", "cointelegraph.com",
  "dlnews.com", "ethereum.org", "blog.ethereum.org",
];

export const SECTIONS = [
  {
    id: "oil",
    title: "Oil & Commodity Trading",
    emoji: "🛢️",
    focus:
      "Major oil-market and commodity-trading events: crude prices (Brent/WTI) and why they moved, OPEC+ decisions, " +
      "sanctions, supply disruptions, big deals, tenders, and news about trading houses (Vitol, Trafigura, Glencore, " +
      "Gunvor, Mercuria, etc.). The reader recently interned at Stonewin, a commodity trading company.",
    feeds: [
      { type: "gnews", url: gnews("(oil OR crude OR Brent OR OPEC) (price OR market OR supply OR output)", { days: 1 }) },
      { type: "gnews", url: gnews("(\"commodity trader\" OR \"commodity trading\" OR Vitol OR Trafigura OR Glencore OR Gunvor OR Mercuria)", { days: 2 }) },
      { type: "gnews", url: gnews("(oil tender OR fuel tender OR crude cargo) (awarded OR wins OR won)", { days: 3 }) },
      { type: "rss", url: "https://www.eia.gov/rss/todayinenergy.xml", trusted: true, maxAgeDays: 3 },
    ],
  },
  {
    id: "stonewin",
    title: "Stonewin Watch",
    emoji: "🏢",
    parent: "oil",
    // Rare news, so we look back 90 days and don't restrict publishers (the AI flags weak sources).
    feeds: [
      { type: "gnews", url: gnews("Stonewin", { days: 90 }), trustedOnly: false, mustMatch: /stonewin/i },
      { type: "gnews", url: gnews("Stonewin", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /stonewin/i },
    ],
    maxAgeDays: 90,
  },
  {
    id: "latvia",
    title: "Latvia: Construction & Corruption",
    emoji: "🏗️",
    focus:
      "Latvian (and wider Baltic) construction sector news and corruption/abuse cases: KNAB investigations, " +
      "procurement and tender scandals, building cartels, Rail Baltica, big public projects, court cases, " +
      "arrests, and politicians or officials involved. Translate Latvian-language headlines into English.",
    feeds: [
      { type: "gnews", url: gnews("Latvia (construction OR builders OR \"Rail Baltica\" OR procurement OR tender)", { days: 3 }) },
      { type: "gnews", url: gnews("(Latvia OR Riga OR Baltic) (corruption OR KNAB OR bribery OR scandal OR cartel OR fraud)", { days: 3 }) },
      { type: "gnews", url: gnews("(būvniecība OR būvnieki OR \"Rail Baltica\" OR iepirkums)", { lang: "lv", days: 2 }) },
      { type: "gnews", url: gnews("(KNAB OR korupcija OR kukulis OR kukuļ OR prokuratūra)", { lang: "lv", days: 2 }) },
      {
        type: "rss", url: "https://eng.lsm.lv/rss/", trusted: true, maxAgeDays: 3,
        mustMatch: /construct|build|rail baltica|tender|procure|corrupt|knab|brib|scandal|cartel|fraud|court|arrest|prosecut/i,
      },
    ],
  },
  {
    id: "eth",
    title: "Ethereum",
    emoji: "💎",
    focus:
      "News that moves the Ethereum (ETH) price: ETF flows, regulation (SEC, EU MiCA), protocol upgrades, " +
      "big hacks, whale/institutional moves, macro (Fed rates, inflation, risk appetite) and overall crypto market " +
      "moves. Explain plainly WHY ETH moved today.",
    feeds: [
      { type: "gnews", url: gnews("(Ethereum OR ether OR ETH) (price OR ETF OR upgrade OR SEC OR rally OR falls)", { days: 1 }) },
      { type: "gnews", url: gnews("(crypto OR bitcoin) (SEC OR regulation OR ETF OR \"Federal Reserve\")", { days: 1 }) },
      { type: "gnews", url: gnews("(\"Federal Reserve\" OR inflation OR \"rate cut\") markets", { days: 1 }), limit: 5 },
      { type: "rss", url: "https://www.coindesk.com/arc/outboundfeeds/rss/", trusted: true, maxAgeDays: 1.5, mustMatch: /ether|eth\b|crypto market|etf|sec\b|stablecoin/i },
      { type: "rss", url: "https://www.theblock.co/rss.xml", trusted: true, maxAgeDays: 1.5, mustMatch: /ether|eth\b|etf|sec\b/i },
      { type: "rss", url: "https://decrypt.co/feed", trusted: true, maxAgeDays: 1.5, mustMatch: /ether|eth\b|etf|sec\b/i },
    ],
  },
];
