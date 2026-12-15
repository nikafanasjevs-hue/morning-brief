// Daily job: fetch news from trusted sources, summarise it, write data/news.json.
// Run: node scripts/build-brief.mjs   (ANTHROPIC_API_KEY optional – enables plain-English summaries)
import { XMLParser } from "fast-xml-parser";
import fs from "node:fs/promises";
import path from "node:path";
import { SECTIONS, TRUSTED_DOMAINS } from "./sources.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");
const UA = "Mozilla/5.0 (compatible; MorningBriefBot/1.0)";
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });

const now = Date.now();
const DAY = 86400000;

// ---------- helpers ----------
const strip = (s = "") =>
  String(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
const text = (v) => (v == null ? "" : typeof v === "object" ? v["#text"] ?? "" : String(v));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const isTrusted = (domain) => TRUSTED_DOMAINS.some((d) => domain === d || domain.endsWith("." + d));
const normTitle = (t) => t.toLowerCase().replace(/[^a-z0-9āčēģīķļņšūž ]/gi, "").split(" ").slice(0, 9).join(" ");

async function fetchText(url, ms = 20000) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function readFeed(feed, sectionMaxAge) {
  const xml = await fetchText(feed.url);
  const doc = parser.parse(xml);
  const raw = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
  const items = Array.isArray(raw) ? raw : [raw];
  const maxAge = (feed.maxAgeDays ?? sectionMaxAge ?? 3) * DAY;
  const out = [];
  for (const it of items) {
    let title = strip(text(it.title));
    const link = typeof it.link === "object" ? it.link["@href"] ?? text(it.link) : text(it.link);
    const date = Date.parse(text(it.pubDate) || text(it.published) || text(it.updated) || text(it["dc:date"]));
    let source = "", domain = host(link);
    if (feed.type === "gnews") {
      source = text(it.source);
      domain = host(it.source?.["@url"] ?? "");
      // Google News titles end with " - Publisher"
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    } else {
      source = strip(text(doc?.rss?.channel?.title)) || domain;
    }
    const desc = feed.type === "gnews" ? "" : strip(text(it.description) || text(it.summary)).slice(0, 400);
    if (!title || !link) continue;
    if (!Number.isNaN(date) && now - date > maxAge) continue;
    const trusted = feed.trusted || isTrusted(domain);
    if (feed.trustedOnly !== false && !trusted) continue;
    if (feed.mustMatch && !feed.mustMatch.test(`${title} ${desc}`)) continue;
    out.push({ title, link, source: source || domain, domain, trusted, date: Number.isNaN(date) ? null : new Date(date).toISOString(), desc });
    if (feed.limit && out.length >= feed.limit) break;
  }
  return out;
}

async function collect(section) {
  const results = await Promise.allSettled(section.feeds.map((f) => readFeed(f, section.maxAgeDays)));
  const seen = new Set();
  const items = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") return console.warn(`  ! ${section.id} feed ${i}: ${r.reason?.message}`);
    for (const it of r.value) {
      const key = normTitle(it.title);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(it);
    }
  });
  items.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  console.log(`  ${section.id}: ${items.length} items`);
  return items.slice(0, 40);
}

// ---------- market prices (best effort) ----------
async function prices() {
  const out = {};
  try {
    const j = JSON.parse(await fetchText("https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd,eur&include_24hr_change=true"));
    out.eth = { usd: j.ethereum.usd, eur: j.ethereum.eur, change24h: j.ethereum.usd_24h_change };
    const w = JSON.parse(await fetchText("https://api.coingecko.com/api/v3/coins/ethereum/market_chart?vs_currency=usd&days=7&interval=daily"));
    const first = w.prices?.[0]?.[1];
    if (first) out.eth.change7d = ((j.ethereum.usd - first) / first) * 100;
  } catch (e) { console.warn("  ! ETH price:", e.message); }
  for (const [key, sym, name] of [["brent", "BZ=F", "Brent"], ["wti", "CL=F", "WTI"]]) {
    try {
      const j = JSON.parse(await fetchText(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}?range=5d&interval=1d`));
      const r = j.chart.result[0];
      const closes = (r.indicators?.quote?.[0]?.close ?? []).filter((c) => c != null);
      const price = r.meta.regularMarketPrice;
      // compare with the last completed daily close before today's
      const prev = closes.length >= 2 ? closes[closes.length - 2] : null;
      out[key] = { name, usd: price, change24h: prev ? ((price - prev) / prev) * 100 : null };
      await new Promise((ok) => setTimeout(ok, 1500)); // be gentle (rate limits)
    } catch (e) { console.warn(`  ! ${name} price:`, e.message); }
  }
  return out;
}

// ---------- AI summaries (optional) ----------
const STORY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tldr", "stories"],
  properties: {
    tldr: { type: "string" },
    stories: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["headline", "summary", "why_it_matters", "importance", "sources"],
        properties: {
          headline: { type: "string" },
          summary: { type: "string" },
          why_it_matters: { type: "string" },
          importance: { type: "string", enum: ["high", "medium", "low"] },
          sources: { type: "array", items: { type: "integer" } },
        },
      },
    },
  },
};

async function summarise(client, section, items, extra = "") {
  if (!items.length) return null;
  const list = items.map((it, i) => `[${i}] ${it.title} — ${it.source}${it.trusted ? "" : " (UNVERIFIED SOURCE)"} (${it.date?.slice(0, 10) ?? "?"})${it.desc ? `\n    ${it.desc}` : ""}`).join("\n");
  const prompt = `You write a short morning news brief for a busy young professional. Section: "${section.title}".
Focus: ${section.focus}
${extra}
Below are today's headlines (numbered). Use ONLY facts stated in them — do not add numbers, names or events that are not in the list. If headlines conflict, say so. Ignore items that are off-topic, minor, or duplicates.

Return:
- tldr: 1–2 plain-English sentences on the single most important thing today.
- stories: the 3–6 most important stories, most important first. Each: a short headline (max 10 words), a summary (max 2 short sentences, no jargon — explain terms like "OPEC+" or "ETF" briefly if used), why_it_matters (1 sentence), importance, and sources = the [numbers] of the headlines it is based on.
Write in English even if headlines are Latvian.

Headlines:
${list}`;

  const res = await client.beta.messages.create({
    model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: STORY_SCHEMA } },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("model declined");
  const out = JSON.parse(res.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
  out.stories = out.stories.map((s) => ({
    ...s,
    links: [...new Set(s.sources)].filter((i) => items[i]).map((i) => ({ url: items[i].link, source: items[i].source })),
  }));
  return out;
}

// ---------- main ----------
async function main() {
  console.log("Fetching news…");
  const raw = {};
  for (const s of SECTIONS) raw[s.id] = await collect(s);
  const market = await prices();

  let client = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    client = new Anthropic();
  } else console.log("No ANTHROPIC_API_KEY: headlines only (no AI summaries).");

  const sections = [];
  for (const s of SECTIONS.filter((x) => !x.parent)) {
    let extra = "";
    if (s.id === "eth" && market.eth) {
      extra = `Market data (CoinGecko): ETH is $${market.eth.usd?.toFixed(0)}, ${market.eth.change24h?.toFixed(1)}% in 24h${market.eth.change7d != null ? `, ${market.eth.change7d.toFixed(1)}% in 7 days` : ""}. Make the tldr explain why ETH moved, based on the headlines; if headlines don't explain it, say the move has no clear single cause.`;
    }
    if (s.id === "oil" && market.brent) {
      extra = `Market data: Brent $${market.brent.usd?.toFixed(2)} (${market.brent.change24h?.toFixed(1)}% vs previous close)${market.wti ? `, WTI $${market.wti.usd?.toFixed(2)}` : ""}.`;
    }
    let ai = null;
    if (client) {
      try { ai = await summarise(client, s, raw[s.id], extra); }
      catch (e) { console.warn(`  ! AI summary for ${s.id} failed: ${e.message}`); }
    }
    const section = { id: s.id, title: s.title, emoji: s.emoji, tldr: ai?.tldr ?? null, stories: ai?.stories ?? null, headlines: raw[s.id].slice(0, ai ? 12 : 10) };
    if (s.id === "oil") {
      const sw = raw.stonewin ?? [];
      section.watch = { title: "Stonewin Watch", items: sw.slice(0, 8), note: sw.length ? null : "No Stonewin news in the last 90 days." };
    }
    sections.push(section);
  }

  const date = new Date().toISOString().slice(0, 10);
  const brief = { generatedAt: new Date().toISOString(), date, aiSummaries: !!client, ntfyTopic: process.env.NTFY_TOPIC || null, market, sections };
  await fs.mkdir(path.join(DATA, "archive"), { recursive: true });
  await fs.writeFile(path.join(DATA, "news.json"), JSON.stringify(brief, null, 1));
  await fs.writeFile(path.join(DATA, "archive", `${date}.json`), JSON.stringify(brief));

  // keep an index of the last 30 days for the "previous days" picker
  const files = (await fs.readdir(path.join(DATA, "archive"))).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse();
  for (const f of files.slice(30)) await fs.unlink(path.join(DATA, "archive", f));
  await fs.writeFile(path.join(DATA, "archive", "index.json"), JSON.stringify(files.slice(0, 30).map((f) => f.slice(0, 10))));

  // one-line text for the phone notification
  const top = sections.map((s) => `${s.emoji} ${s.tldr ?? s.headlines[0]?.title ?? "No major news"}`).join("\n");
  await fs.writeFile(path.join(DATA, "notification.txt"), top.slice(0, 1000));
  console.log("Done:", sections.map((s) => `${s.id}=${s.headlines.length}`).join(" "));
}

main().catch((e) => { console.error(e); process.exit(1); });
