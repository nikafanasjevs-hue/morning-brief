// Daily job: fetch news from trusted sources, rank the top 10 per section, write data/news.json.
// Run: node scripts/build-brief.mjs   (ANTHROPIC_API_KEY optional – enables short plain-English summaries)
import { XMLParser } from "fast-xml-parser";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import fs from "node:fs/promises";
import path from "node:path";
import { SECTIONS, TRUSTED_DOMAINS, TOP_TIER } from "./sources.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DATA = path.join(ROOT, "data");
const UA = "Mozilla/5.0 (compatible; NA-MorningBrief/1.0)";
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
const now = Date.now();
const HOUR = 3600000, DAY = 24 * HOUR;
const TOP_N = 10;

// ---------- helpers ----------
const strip = (s = "") =>
  String(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#8217;/g, "'").replace(/&#8220;|&#8221;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/\s+/g, " ").trim();
const text = (v) => (v == null ? "" : typeof v === "object" ? v["#text"] ?? "" : String(v));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const endsWithDomain = (domain, list) => list.some((d) => domain === d || domain.endsWith("." + d));
const normTitle = (t) => t.toLowerCase().replace(/[^a-z0-9āčēģīķļņšūž ]/gi, "").split(" ").filter(Boolean).slice(0, 8).join(" ");
const words = (s, n) => { const w = String(s).split(/\s+/); return w.length > n ? w.slice(0, n).join(" ") + "…" : s; };
const cleanTitle = (t) => t.replace(/\s*\/\s*Article$/i, "").replace(/\s*\|\s*[^|]{2,30}$/, "").trim();

// Shorter headline for the list: drop labels like "COMMENTARY:" / "Video." and long tails
const LABEL = /^(commentary|analysis|opinion|explainer|exclusive|update \d*|breaking|video|photo|foto|watch|live|podcast|demand|supply|overview|inventories|opec-plus|markets?|interview|intervija|viedoklis)\s*[:.|–-]\s*/i;
function shortTitle(t) {
  let s = t.replace(LABEL, "").replace(LABEL, "").replace(/^["“](.*)["”]$/, "$1").trim();
  const n = s.split(/\s+/).length;
  if (n > 12) {
    // "Main point – extra detail" or "Main point: extra detail" → keep the main point
    const parts = s.split(/\s[–—-]\s|:\s|;\s/);
    if (parts[0].split(/\s+/).length >= 6) s = parts[0];
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// First sentence of a teaser, max ~22 words
function firstSentence(t) {
  if (!t) return null;
  const clean = t.replace(/^(today|šodien|vakar|yesterday),?\s*\d{1,2}[:.]\d{2}\s*/i, "").replace(/^authors?:.*?\)\s*/i, "").trim();
  const m = clean.match(/^(.{20,}?[.!?])(\s|$)/);
  return words(m ? m[1] : clean, 22);
}
const tokens = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9āčēģīķļņšūž ]/gi, " ").split(/\s+/).filter((w) => w.length > 3));
function similar(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.6 && both >= 3;
}
const isLatvian = (t) => /[āčēģīķļņšūž]/i.test(t) || /\b(un|ar|par|kas|uz|no|tiek|ir)\b/.test(t);
// Pieces that are rarely "news": opinion, price tickers, podcasts, listicles
const LOW_VALUE = /commentary|opinion|column|podcast|\bvideo\b|breakingviews|economist's chair|what to know|live updates|price today|current price of|price prediction|prediction:|how to |\d+ things|quiz|horoscope|viedoklis|komentārs/i;
const BIG = /billion|miljard|\bmillion|miljon|record|biggest|largest|lielāk|historic|first time|ban\b|aizliedz|sanction|arrest|aizturē|charged|apsūdz|collapse|bankrupt|maksātnespēj|crash|surge|plunge|soar|slump|war\b|attack|strike/i;

async function fetchText(url, ms = 20000) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en,lv;q=0.8" }, signal: AbortSignal.timeout(ms), redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function pool(items, n, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()); }));
}

// ---------- reading feeds ----------
async function readFeed(feed, sectionMaxAge) {
  const doc = parser.parse(await fetchText(feed.url));
  const raw = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? [];
  const items = Array.isArray(raw) ? raw : [raw];
  const maxAge = (feed.maxAgeDays ?? sectionMaxAge ?? 3) * DAY;
  const out = [];
  for (const it of items) {
    let title = strip(text(it.title));
    let link = (typeof it.link === "object" ? it.link["@href"] ?? text(it.link) : text(it.link)).trim().replace(/^http:\/\//, "https://");
    const date = Date.parse(text(it.pubDate) || text(it.published) || text(it.updated) || text(it["dc:date"]));
    let source, domain;
    if (feed.type === "gnews") {
      source = text(it.source);
      domain = host(it.source?.["@url"] ?? "");
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    } else {
      domain = host(link);
      source = strip(text(doc?.rss?.channel?.title)).replace(/\s*[-–|:].*$/, "") || domain;
    }
    title = cleanTitle(title);
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    title = title.replace(/\s+-\s+The Baltic Times$/i, "");
    const desc = feed.type === "gnews" ? "" : strip(text(it.description) || text(it.summary));
    if (!title || !link) continue;
    if (!Number.isNaN(date) && now - date > maxAge) continue;
    const trusted = endsWithDomain(domain, TRUSTED_DOMAINS);
    if (feed.trustedOnly !== false && !trusted) continue;
    if (feed.mustMatch && !feed.mustMatch.test(`${title} ${desc}`)) continue;
    out.push({
      title, link, source: source || domain, domain, trusted,
      direct: feed.type !== "gnews", // direct publisher link → can be read inside the app
      date: Number.isNaN(date) ? null : new Date(date).toISOString(),
      desc: desc.slice(0, 500), coverage: 1,
    });
    if (feed.limit && out.length >= feed.limit) break;
  }
  return out;
}

async function collect(section) {
  const results = await Promise.allSettled(section.feeds.map((f) => readFeed(f, section.maxAgeDays)));
  const items = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") return console.warn(`  ! ${section.id} feed ${i}: ${r.reason?.message}`);
    for (const it of r.value) {
      const seen = items.find((x) => normTitle(x.title) === normTitle(it.title) || similar(x.title, it.title));
      if (seen) {
        if (seen.domain !== it.domain) seen.coverage++;    // same story on several sites = more important
        // prefer a version we can read in the app, then an English one
        if ((it.direct && !seen.direct) || (it.direct === seen.direct && isLatvian(seen.title) && !isLatvian(it.title)))
          Object.assign(seen, { title: it.title, link: it.link, direct: it.direct, source: it.source, domain: it.domain, desc: it.desc || seen.desc });
      } else items.push(it);
    }
  });
  console.log(`  ${section.id}: ${items.length} items`);
  return items;
}

// Ranking used when there's no AI (and to pick which stories the AI sees first)
function score(it, section) {
  const t = `${it.title} ${it.desc}`;
  const age = it.date ? (now - Date.parse(it.date)) / HOUR : 48;
  return Math.min(it.coverage, 5) * 3
    + (section.important?.test(t) ? 3 : 0)
    + (BIG.test(t) ? 2 : 0)
    + (endsWithDomain(it.domain, TOP_TIER) ? 2 : 0)
    + (it.trusted ? 1 : 0)
    + (age < 12 ? 2 : age < 24 ? 1 : age > 48 ? -2 : 0)
    + (it.direct ? 0.5 : 0)
    - (LOW_VALUE.test(it.title) ? 6 : 0)
    - (isLatvian(it.title) ? 1 : 0);          // an English version of the same story wins
}

// Top N, but at most `perSource` stories from one news site (more variety)
function pickTop(items, n, perSource = 3) {
  const out = [], count = {};
  for (const it of items) {
    const k = it.domain || it.source;
    if ((count[k] ?? 0) >= perSource) continue;
    count[k] = (count[k] ?? 0) + 1;
    out.push(it);
    if (out.length >= n) break;
  }
  return out;
}

// ---------- article text for the in-app reader ----------
async function enrich(it) {
  if (!it.direct || it.enriched) return;
  it.enriched = true;
  try {
    const { document } = parseHTML(await fetchText(it.link, 15000));
    const meta = (sel) => document.querySelector(sel)?.getAttribute("content")?.trim();
    const img = meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]');
    if (img && /^https:\/\//.test(img)) it.image = img;
    it.blurb = strip(meta('meta[property="og:description"]') || meta('meta[name="description"]') || "");
    const article = new Readability(document).parse();
    const body = strip(article?.textContent || "");
    if (body.split(" ").length > 80) it.text = words(body, 450); // only used to write the summary, never published
  } catch (e) { /* page blocked or slow – the story still shows, from its headline */ }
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
      const prev = closes.length >= 2 ? closes[closes.length - 2] : null;
      out[key] = { name, usd: price, change24h: prev ? ((price - prev) / prev) * 100 : null };
      await new Promise((ok) => setTimeout(ok, 1500));
    } catch (e) { console.warn(`  ! ${name} price:`, e.message); }
  }
  return out;
}

// ---------- AI: pick + rank the top 10 and write them short ----------
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["tldr", "stories"],
  properties: {
    tldr: { type: "string" },
    stories: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["i", "title", "summary", "points", "why"],
        properties: {
          i: { type: "integer" },
          title: { type: "string" },
          summary: { type: "string" },
          points: { type: "array", items: { type: "string" } },
          why: { type: "string" },
        },
      },
    },
  },
};

async function aiRank(ai, section, cands, extra) {
  const textWords = 450;
  const list = cands.map((c, i) =>
    `[${i}] ${c.title}\n    source: ${c.source}${c.trusted ? "" : " (unverified)"} · ${c.date?.slice(0, 16).replace("T", " ") ?? "?"} · in ${c.coverage} outlet(s)` +
    (c.text ? `\n    article: ${words(c.text, textWords)}` : c.blurb || c.desc ? `\n    teaser: ${words(c.blurb || c.desc, 60)}` : "")).join("\n");

  const prompt = `You edit a morning news app. The reader has 10 minutes and wants it SHORT and SIMPLE.
Section: "${section.title}". What matters: ${section.focus}
${extra}

Pick the most important stories from the numbered list and RANK them, most important first (max ${TOP_N}).
Rank by: how big the impact is (money, markets, people, laws, arrests), how new it is, and how many outlets cover it.
Leave out small, routine or off-topic stories even if that means fewer than ${TOP_N}. Merge duplicates (use the best one).

Write in very simple English (short words, short sentences, no jargon; translate Latvian):
- title: max 8 words
- summary: 1 sentence, max 20 words
- points: 2–3 bullets, each max 12 words (only if there is article text; otherwise 0–1)
- why: why it matters to the reader, max 15 words
- tldr: today's single most important thing, max 20 words
Use ONLY facts in the list. Never invent numbers, names or events. "i" = the story's [number].

Stories:
${list}`;

  const out = await askClaude(ai.client, prompt);
  const used = new Set();
  const stories = out.stories.filter((s) => cands[s.i] && !used.has(s.i) && used.add(s.i)).slice(0, TOP_N)
    .map((s) => ({ ...story(cands[s.i]), title: s.title, summary: s.summary, points: s.points.slice(0, 3), why: s.why }));
  return { tldr: out.tldr, stories };
}

// Paid option: Claude (set the ANTHROPIC_API_KEY secret)
async function askClaude(client, prompt) {
  const res = await client.beta.messages.create({
    model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("model declined");
  return JSON.parse(res.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
}

function story(c) {
  const lead = c.blurb || c.desc || (c.text ? words(c.text, 40) : "");
  return {
    title: shortTitle(c.title),
    fullTitle: c.title,
    summary: firstSentence(lead),
    lang: isLatvian(c.title) ? "lv" : "en",
    points: [], why: null,
    source: c.source, url: c.link, date: c.date, image: c.image ?? null,
    readable: !!(c.text || c.blurb), trusted: c.trusted, coverage: c.coverage,
  };
}

const watchItem = (c) => ({ title: shortTitle(c.title), source: c.source, url: c.link, date: c.date, trusted: c.trusted });

// ---------- main ----------
async function main() {
  console.log("Fetching news…");
  const raw = {};
  for (const s of SECTIONS) raw[s.id] = await collect(s);
  const market = await prices();

  let ai = null;
  if (process.env.ANTHROPIC_API_KEY) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    ai = { provider: "claude", client: new Anthropic(), small: false };
    console.log("AI: Claude");
  } else console.log("No AI: ranking by rules, no summaries.");

  const sections = [];
  for (const s of SECTIONS.filter((x) => !x.parent)) {
    let items = raw[s.id].map((it) => ({ ...it, score: score(it, s) })).sort((a, b) => b.score - a.score);
    if (!ai && s.relevant) items = items.filter((it) => s.relevant.test(`${it.title} ${it.desc}`));

    const cands = ai ? items.slice(0, 35) : pickTop(items, TOP_N);
    await pool(cands.filter((c) => c.direct).slice(0, ai ? 15 : TOP_N), 4, enrich);

    let extra = "";
    if (s.id === "eth" && market.eth) extra = `Market: ETH $${market.eth.usd?.toFixed(0)}, ${market.eth.change24h?.toFixed(1)}% in 24h${market.eth.change7d != null ? `, ${market.eth.change7d.toFixed(1)}% in 7 days` : ""}. The tldr must say why ETH moved, from the stories; if they don't explain it, say there's no clear single reason.`;
    if (s.id === "oil" && market.brent) extra = `Market: Brent $${market.brent.usd?.toFixed(2)} (${market.brent.change24h?.toFixed(1)}% vs previous close)${market.wti ? `, WTI $${market.wti.usd?.toFixed(2)}` : ""}.`;

    let result = null;
    if (ai) {
      try { result = await aiRank(ai, s, cands, extra); }
      catch (e) { console.warn(`  ! AI for ${s.id} failed, using rules: ${e.message}`); }
    }
    const stories = (result?.stories ?? cands.slice(0, TOP_N).map(story)).map((st, i) => ({ rank: i + 1, ...st }));

    const watches = SECTIONS.filter((w) => w.parent === s.id).map((w) => {
      const its = raw[w.id].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")).slice(0, 8).map(watchItem);
      return { id: w.id, title: w.title, items: its, note: its.length ? null : "No news in the last 90 days." };
    });

    sections.push({ id: s.id, title: s.title, short: s.short, emoji: s.emoji, tldr: result?.tldr ?? null, stories, watches });
    console.log(`  → ${s.id}: ${stories.length} ranked (${stories.filter((x) => x.readable).length} readable in app)`);
  }

  const date = new Date().toISOString().slice(0, 10);
  const brief = { generatedAt: new Date().toISOString(), date, aiSummaries: sections.some((x) => x.tldr || x.stories.some((st) => st.why)), aiProvider: ai?.provider ?? null, ntfyTopic: process.env.NTFY_TOPIC || null, market, sections };
  await fs.mkdir(path.join(DATA, "archive"), { recursive: true });
  await fs.writeFile(path.join(DATA, "news.json"), JSON.stringify(brief, null, 1));
  await fs.writeFile(path.join(DATA, "archive", `${date}.json`), JSON.stringify(brief));

  const files = (await fs.readdir(path.join(DATA, "archive"))).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort().reverse();
  for (const f of files.slice(30)) await fs.unlink(path.join(DATA, "archive", f));
  await fs.writeFile(path.join(DATA, "archive", "index.json"), JSON.stringify(files.slice(0, 30).map((f) => f.slice(0, 10))));

  // phone notification: the #1 story of each section
  const note = sections.map((s) => `${s.emoji} ${s.tldr ?? s.stories[0]?.title ?? "No big news today"}`).join("\n");
  await fs.writeFile(path.join(DATA, "notification.txt"), note.slice(0, 1000));
  console.log("Done.");
}

main().catch((e) => { console.error(e); process.exit(1); });
