const $ = (s) => document.querySelector(s);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : "#");
const NTFY_TOPIC_FALLBACK = "morning-brief-news";

let brief = null;
let current = localStorage.getItem("tab") || "oil";

function pct(v) {
  if (v == null || Number.isNaN(v)) return "";
  const cls = v >= 0 ? "up" : "down";
  return `<span class="${cls}">${v >= 0 ? "▲" : "▼"} ${Math.abs(v).toFixed(1)}%</span>`;
}
function ago(iso) {
  if (!iso) return "";
  const h = Math.round((Date.now() - Date.parse(iso)) / 3600000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function renderTicker(m = {}) {
  const chips = [];
  if (m.brent) chips.push(`<span class="chip">Brent <b>$${m.brent.usd.toFixed(2)}</b> ${pct(m.brent.change24h)}</span>`);
  if (m.wti) chips.push(`<span class="chip">WTI <b>$${m.wti.usd.toFixed(2)}</b> ${pct(m.wti.change24h)}</span>`);
  if (m.eth) chips.push(`<span class="chip">ETH <b>$${Math.round(m.eth.usd).toLocaleString("en-US")}</b> ${pct(m.eth.change24h)} 24h</span>`);
  if (m.eth?.change7d != null) chips.push(`<span class="chip">ETH 7d ${pct(m.eth.change7d)}</span>`);
  $("#ticker").innerHTML = chips.join("");
}

function headlineList(items) {
  return `<ul class="headlines">${items.map((h) => `
    <li><a href="${esc(safeUrl(h.link))}" target="_blank" rel="noopener">${esc(h.title)}</a>
      <span class="sub">${esc(h.source)}${h.trusted ? "" : '<span class="unverified">unverified source</span>'} · ${ago(h.date)}</span></li>`).join("")}</ul>`;
}

function readMinutes(sec) {
  const words = [sec.tldr, ...(sec.stories ?? []).flatMap((s) => [s.headline, s.summary, s.why_it_matters])].join(" ").split(/\s+/).length
    + (sec.stories ? 0 : sec.headlines.length * 15);
  return Math.max(1, Math.round(words / 200));
}

function renderSection() {
  const sec = brief.sections.find((s) => s.id === current) ?? brief.sections[0];
  current = sec.id;
  let html = `<div class="section-head"><h2>${sec.emoji} ${esc(sec.title)}</h2><span class="read-time">~${readMinutes(sec)} min read</span></div>`;

  if (sec.tldr) html += `<div class="tldr"><div class="label">In one line</div><p>${esc(sec.tldr)}</p></div>`;

  if (sec.stories?.length) {
    html += sec.stories.map((s) => `
      <article class="card story">
        <h3><span class="dot ${esc(s.importance)}" title="${esc(s.importance)} importance"></span>${esc(s.headline)}</h3>
        <p>${esc(s.summary)}</p>
        <p class="why"><b>Why it matters:</b> ${esc(s.why_it_matters)}</p>
        <div class="sources">${(s.links ?? []).map((l) => `<a class="src" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.source)} ↗</a>`).join("")}</div>
      </article>`).join("");
  } else if (!brief.aiSummaries) {
    html += `<div class="notice">Showing top headlines. Add an AI key to get short plain-English summaries (see README).</div>`;
  }

  if (sec.watch) {
    html += `<section class="card watch"><h3>🏢 ${esc(sec.watch.title)} <span class="read-time">· last 90 days</span></h3>
      ${sec.watch.items.length ? headlineList(sec.watch.items) : `<p class="why">${esc(sec.watch.note)}</p>`}</section>`;
  }

  if (sec.headlines.length) {
    const list = headlineList(sec.headlines);
    html += sec.stories?.length
      ? `<details class="more"><summary>All headlines (${sec.headlines.length})</summary>${list}</details>`
      : `<section class="card">${list}</section>`;
  } else {
    html += `<p class="empty">No major news today.</p>`;
  }

  $("#main").innerHTML = html;
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.id === current)));
  localStorage.setItem("tab", current);
}

function renderTabs() {
  $("#tabs").innerHTML = brief.sections.map((s) =>
    `<button data-id="${s.id}" role="tab"><span class="e">${s.emoji}</span>${esc(s.title.split(/[:&]/)[0].trim())}</button>`).join("");
  $("#tabs").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    current = b.dataset.id;
    renderSection();
    window.scrollTo({ top: 0 });
  };
}

async function load(day) {
  const url = day ? `data/archive/${day}.json` : "data/news.json";
  try {
    const res = await fetch(`${url}?t=${Date.now()}`);
    brief = await res.json();
  } catch {
    $("#main").innerHTML = `<p class="empty">Couldn't load the brief. Check your connection.</p>`;
    return;
  }
  const d = new Date(brief.generatedAt);
  $("#meta").textContent = `${d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} · updated ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  $("#topic").textContent = brief.ntfyTopic || NTFY_TOPIC_FALLBACK;
  renderTicker(brief.market);
  renderTabs();
  renderSection();
}

async function loadDays() {
  try {
    const days = await (await fetch(`data/archive/index.json?t=${Date.now()}`)).json();
    $("#day").innerHTML = `<option value="">Today</option>` + days.slice(1).map((d) => `<option value="${d}">${d}</option>`).join("");
  } catch { $("#day").hidden = true; }
  $("#day").onchange = (e) => load(e.target.value);
}

// ---- settings / install / share ----
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; $("#install-btn").hidden = false; });
$("#install-btn").onclick = async () => { installPrompt?.prompt(); installPrompt = null; $("#install-btn").hidden = true; };
$("#settings-btn").onclick = () => $("#settings").showModal();
$("#copy-topic").onclick = () => navigator.clipboard?.writeText($("#topic").textContent);
$("#share-btn").onclick = async () => {
  const data = { title: "Morning Brief", text: "Daily 10-min brief: oil & trading, Latvia construction & corruption, Ethereum", url: location.href.split("?")[0] };
  if (navigator.share) navigator.share(data).catch(() => {});
  else { await navigator.clipboard?.writeText(data.url); alert("Link copied!"); }
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

loadDays();
load();
