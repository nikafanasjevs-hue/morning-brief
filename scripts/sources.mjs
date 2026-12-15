// Where the news comes from. Edit this file to add or remove topics/sources.
//
// type "gnews": a Google News search (aggregates many publishers). Only items whose
//               publisher is on TRUSTED_DOMAINS are kept, unless trustedOnly is false.
//               These links can't be read inside the app, so they open the original.
// type "rss":   a publisher's own RSS feed. These articles can be read inside the app.
// mustMatch:    keep only items whose title/description matches this pattern.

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
  "naturalgasintel.com", "iea.org", "eia.gov", "opec.org", "gtreview.com", "swissinfo.ch",
  "shipandbunker.com", "bunkerspot.com", "manifoldtimes.com", "bunkermarket.com", "ship.energy",
  "nspa.nato.int", "dla.mil", "gcaptain.com", "splash247.com",
  // Baltics / Latvia
  "lsm.lv", "eng.lsm.lv", "delfi.lv", "rus.delfi.lv", "tvnet.lv", "diena.lv", "db.lv",
  "la.lv", "nra.lv", "rebaltica.lv", "irir.lv", "baltictimes.com", "leta.lv", "lvportals.lv",
  "err.ee", "lrt.lt", "bnn-news.com", "kp.gov.lv", "knab.gov.lv",
  // Crypto
  "coindesk.com", "theblock.co", "decrypt.co", "blockworks.co", "cointelegraph.com",
  "dlnews.com", "ethereum.org", "blog.ethereum.org",
];

// Publishers that count extra when ranking without AI (big, well-sourced newsrooms).
export const TOP_TIER = ["reuters.com", "bloomberg.com", "ft.com", "wsj.com", "apnews.com", "lsm.lv", "rebaltica.lv", "argusmedia.com", "energyintel.com", "coindesk.com", "theblock.co"];

export const SECTIONS = [
  {
    id: "oil",
    title: "Oil & Commodity Trading",
    short: "Oil",
    emoji: "🛢️",
    focus:
      "ONLY really big oil-market news, plus anything that affects Stonewin. Stonewin is a trader and supplier of " +
      "petroleum products: fuel for governments and militaries (NATO NSPA and US DLA fuel contracts), ship fuel " +
      "(bunkering, e.g. in Mauritius) and cargo trading. So these matter most: big crude/fuel price moves (diesel, " +
      "jet fuel, VLSFO/HSFO ship fuel), OPEC+ decisions, sanctions, wars or shipping disruptions (Red Sea, Hormuz, " +
      "Black Sea), military/government fuel tenders, ship-fuel rules (IMO), and big moves by trading houses or " +
      "bunker suppliers. SKIP small or routine stories (one company's capex plan, minor appointments, local fuel prices).",
    feeds: [
      { type: "gnews", url: gnews("(oil OR crude OR Brent OR OPEC) (price OR market OR supply OR output)", { days: 1 }) },
      { type: "gnews", url: gnews("(\"commodity trader\" OR \"commodity trading\" OR Vitol OR Trafigura OR Glencore OR Gunvor OR Mercuria)", { days: 2 }) },
      { type: "gnews", url: gnews("(oil tender OR fuel tender OR crude cargo) (awarded OR wins OR won)", { days: 3 }) },
      { type: "gnews", url: gnews("(bunker OR \"marine fuel\" OR VLSFO OR \"ship fuel\") (price OR supply OR market OR IMO)", { days: 2 }) },
      { type: "gnews", url: gnews("(NSPA OR \"Defense Logistics Agency\" OR NATO OR military) fuel (contract OR tender OR supply)", { days: 7 }) },
      { type: "gnews", url: gnews("(\"Red Sea\" OR Hormuz OR tanker OR sanctions) (oil OR fuel) shipping", { days: 2 }) },
      { type: "rss", url: "https://www.rigzone.com/news/rss/rigzone_latest.aspx", maxAgeDays: 2 },
      { type: "rss", url: "https://www.hellenicshippingnews.com/feed/", maxAgeDays: 2, mustMatch: /oil|crude|tanker|opec|brent|refin|fuel|lng|commodit/i },
      { type: "rss", url: "https://www.eia.gov/rss/todayinenergy.xml", maxAgeDays: 3 },
    ],
  },
  {
    id: "stonewin",
    title: "Stonewin Watch",
    parent: "oil",
    // Rare news, so we look back 90 days and don't restrict publishers (shown as "unverified source").
    feeds: [
      { type: "gnews", url: gnews("Stonewin", { days: 90 }), trustedOnly: false, mustMatch: /stonewin/i },
      { type: "gnews", url: gnews("Stonewin", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /stonewin/i },
    ],
    maxAgeDays: 90,
  },
  {
    id: "latvia",
    title: "Latvia: Construction & Corruption",
    short: "Latvia",
    emoji: "🏗️",
    focus:
      "Latvian and Baltic construction news and corruption cases: KNAB investigations, bribery, procurement and " +
      "tender scandals, building cartels, Rail Baltica, big public projects, court cases, arrests, and officials " +
      "involved. Translate Latvian into English.",
    important: /knab|corrupt|korup|brib|kukul|arrest|aiztur|detain|scandal|skandāl|cartel|kartel|fraud|krāpš|court|tiesa|prosecut|prokurat|tender|iepirkum|procure|rail baltica|construct|būvn|million|miljon/i,
    // Without AI, only keep Latvia stories that are actually about these topics
    relevant: /knab|corrupt|korup|brib|kukul|cartel|kartel|fraud|krāpš|embezzl|piesavin|launder|atmazg|tender|iepirkum|procure|rail baltica|construct|būvn|būvdarb|būvniek|builder|infrastruct|road works|ceļu būv|state audit|valsts kontrol/i,
    feeds: [
      { type: "gnews", url: gnews("Latvia (construction OR builders OR \"Rail Baltica\" OR procurement OR tender)", { days: 3 }) },
      { type: "gnews", url: gnews("(Latvia OR Riga OR Baltic) (corruption OR KNAB OR bribery OR scandal OR cartel OR fraud)", { days: 3 }) },
      { type: "gnews", url: gnews("(būvniecība OR būvnieki OR \"Rail Baltica\" OR iepirkums)", { lang: "lv", days: 2 }) },
      { type: "gnews", url: gnews("(KNAB OR korupcija OR kukulis OR prokuratūra)", { lang: "lv", days: 2 }) },
      { type: "rss", url: "https://eng.lsm.lv/rss/", maxAgeDays: 3 },
      { type: "rss", url: "https://www.lsm.lv/rss/", maxAgeDays: 2 },
      { type: "rss", url: "https://rebaltica.lv/feed/", maxAgeDays: 14 },
      { type: "rss", url: "https://www.baltictimes.com/rss/", maxAgeDays: 3, mustMatch: /latvia|latvian|riga|rail baltica/i },
    ],
  },
  {
    id: "companies",
    title: "Company Watch",
    parent: "latvia",
    // Companies the reader follows. Rare news, so 90 days back and any publisher (marked "unverified source").
    feeds: [
      { type: "gnews", url: gnews("\"Car Design Solutions\"", { days: 90 }), trustedOnly: false, mustMatch: /car design solutions/i },
      { type: "gnews", url: gnews("\"Car Design Solutions\"", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /car design solutions/i },
      { type: "gnews", url: gnews("Ģeoeksperts OR Geoeksperts", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /ģeoeksperts|geoeksperts/i },
      { type: "gnews", url: gnews("\"RP Infra\"", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /rp infra/i },
      { type: "gnews", url: gnews("\"RP Infra\" Latvia", { days: 90 }), trustedOnly: false, mustMatch: /rp infra/i },
      // "BAGS" is also an ordinary English word, so only exact upper-case "BAGS" next to "SIA" counts
      { type: "gnews", url: gnews("\"SIA BAGS\" OR \"BAGS SIA\"", { lang: "lv", days: 90 }), trustedOnly: false, mustMatch: /SIA\s+["“]?BAGS|BAGS["”]?,?\s+SIA/ },
    ],
    maxAgeDays: 90,
  },
  {
    id: "eth",
    title: "Ethereum",
    short: "Ethereum",
    emoji: "💎",
    focus:
      "News that moves the Ethereum (ETH) price: ETF flows, regulation (SEC, EU MiCA), upgrades, big hacks, " +
      "big investors, macro (Fed rates, inflation) and the overall crypto market.",
    important: /ether|eth\b|etf|sec\b|hack|exploit|upgrade|fed\b|federal reserve|inflation|rate|crash|surge|rally|plunge|liquidat|blackrock|stablecoin/i,
    feeds: [
      { type: "gnews", url: gnews("(Ethereum OR ether OR ETH) (price OR ETF OR upgrade OR SEC OR rally OR falls)", { days: 1 }) },
      { type: "gnews", url: gnews("(crypto OR bitcoin) (SEC OR regulation OR ETF OR \"Federal Reserve\")", { days: 1 }) },
      { type: "gnews", url: gnews("(\"Federal Reserve\" OR inflation OR \"rate cut\") markets", { days: 1 }), limit: 5 },
      { type: "rss", url: "https://www.coindesk.com/arc/outboundfeeds/rss/", maxAgeDays: 1.5, mustMatch: /ether|eth\b|crypto market|etf|sec\b|stablecoin/i },
      { type: "rss", url: "https://www.theblock.co/rss.xml", maxAgeDays: 1.5, mustMatch: /ether|eth\b|etf|sec\b/i },
      { type: "rss", url: "https://decrypt.co/feed", maxAgeDays: 1.5, mustMatch: /ether|eth\b|etf|sec\b/i },
    ],
  },
];
