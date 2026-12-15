# NA: your morning brief

A phone app (installable web app) that gives you a **~10-minute daily brief** in 3 sections:

| Tab | What's in it |
|---|---|
| 🛢️ **Oil & Commodity Trading** | Oil prices (Brent/WTI) and why they moved, OPEC+, sanctions, trading houses (Vitol, Trafigura, Glencore, Gunvor, Mercuria…), tenders, plus a **Stonewin Watch** box (any Stonewin news from the last 90 days) |
| 🏗️ **Latvia: Construction & Corruption** | KNAB cases, procurement/tender scandals, building cartels, Rail Baltica, big public projects. Latvian-language sources are included and translated |
| 💎 **Ethereum** | ETH price (24h / 7d) and the news behind the move: ETFs, regulation, upgrades, hacks, macro (Fed, inflation) |

It updates **every morning at ~06:15 Riga time** and can push a notification to your phone.

## How it works

```
GitHub Actions (daily) → scripts/build-brief.mjs
   ├─ reads Google News searches + publisher RSS feeds (scripts/sources.mjs)
   ├─ keeps only trusted publishers (Reuters, Bloomberg, FT, LSM, Delfi, Re:Baltica, CoinDesk…)
   ├─ (optional) Claude turns the headlines into short plain-English summaries
   ├─ writes data/news.json (+ 30-day archive)
   └─ sends a phone notification via ntfy
GitHub Pages serves the app → you install it on your phone's home screen
```

**Accuracy rules:** only publishers on the `TRUSTED_DOMAINS` list are used, except for Stonewin (it's rarely covered, so any source is shown and labelled *unverified source*). The AI summariser is told to use **only facts in the headlines** and every summary links to its original articles, so you can check them.

## Setup (one time, ~10 minutes)

1. **Put it on GitHub:** create a repository and push this folder to it.
2. **Turn on the website:** repo → *Settings → Pages* → Source: *Deploy from a branch* → `main` / `/ (root)`.
   Your app's link will be `https://<your-username>.github.io/<repo-name>/`.
3. **Notifications:** repo → *Settings → Secrets and variables → Actions → Variables* → add
   `NTFY_TOPIC` = a hard-to-guess name, e.g. `morning-brief-k7q2x9`.
   Then install the **ntfy** app on your phone and subscribe to that topic.
4. **Plain-English AI summaries (recommended):** in the same page, under *Secrets*, add
   `ANTHROPIC_API_KEY` (get a key at console.anthropic.com). Without it, the app still works but shows headlines only.
   It costs a few cents a day.
5. **Run it once now:** *Actions → Daily brief → Run workflow*.

## Install on a phone (you or friends)

- **iPhone:** open the link in Safari → Share → *Add to Home Screen*
- **Android:** open the link in Chrome → ⋮ → *Install app*
- For the daily notification: install **ntfy** and subscribe to the same topic (shown in the app under 🔔).

## Making changes

- **Add/remove topics or sources:** `scripts/sources.mjs`
- **Change the wake-up time:** the `cron` line in `.github/workflows/daily-brief.yml` (time is UTC)
- **Change the look:** `styles.css`, `app.js`
- **Run locally:** `npm install && node scripts/build-brief.mjs`, then `python3 -m http.server` and open http://localhost:8000
