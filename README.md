# Vunta

Free live TV and radio in your browser — [zepvi.vercel.app](https://zepvi.vercel.app).

*Live TV. Less noise. Your channels, worldwide.*

![Vunta home — movie picks and your local channels first](docs/home.png)

## How it works

1. **Open the site.** No account, nothing to install. It guesses your country from your IP and lists your local channels first.
2. **Pick something and press play.** The stream is fetched **directly from the broadcaster's own server** by your browser. Vunta never hosts, stores or re-transmits any video or audio.
3. **Flip TV ⇄ Radio** with the switch in the top bar. The choice is remembered on that device, and the two never mix in any list.
4. **Everything about you stays with you.** Favourites, history, volume and settings live in your own browser.

![Browsing channels — every channel shows its country](docs/channels.png)

## What's inside

- ~10,500 live TV channels and 4,200+ radio stations across 185 countries
- Stream types: **HLS**, **MPEG-DASH**, **MP4/TS files** and **MP3/AAC** radio — the player shows which type it is using
- Search, country and category filters, favourites and history
- Sports schedule (TheSportsDB / API-Football) and movie & anime picks
- Watch parties: synchronised playback and chat, browser-to-browser (WebRTC) — nothing stored on a server
- Light/dark themes, command palette (⌘K), keyboard/remote friendly, installable as a web app

## Run locally

Needs a current Node.js LTS:

```sh
npm ci
npm run dev
```

The channel catalog snapshot ships in `public/data/` — no API keys or backend needed. `npm run data:sync` refreshes it from the community sources.

## Where the data comes from

- Channels: [iptv-org](https://github.com/iptv-org/iptv) (CC0)
- Radio: [radio-playlists](https://github.com/AlonDrilich/radio-playlists) (CC0, built from [Radio Browser](https://www.radio-browser.info))
- Sports: [TheSportsDB](https://www.thesportsdb.com/free_sports_api) · Picks: Cinemeta, Kitsu

Vunta only links to publicly listed streams; availability depends entirely on the broadcaster.

Contact: nttare0@gmail.com
