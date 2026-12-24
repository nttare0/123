/* Device detection: televisions in, phones and desktops out. */
import assert from "node:assert/strict"

import { uaLooksLikeTv } from "../src/lib/device.ts"

const tvs: Record<string, string> = {
  "Samsung Tizen TV":
    "Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1",
  "LG webOS TV":
    "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/68.0.3440.106 Safari/537.36 DMOST/2.0.0",
  "Sony Bravia (Android TV)":
    "Mozilla/5.0 (Linux; Android 9; BRAVIA 4K VH2 Build/PTT1.190515.001.S48) AppleWebKit/537.36 Chrome/69.0.3497.91 TV Safari/537.36",
  "Fire TV Stick":
    "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233; wv) AppleWebKit/537.36 Chrome/74.0.3729.157 Mobile Safari/537.36",
  "Chromecast with Google TV":
    "Mozilla/5.0 (Linux; Android 12; Chromecast Build/STTE.230317.004) AppleWebKit/537.36 Chrome/91.0.4472.120 Safari/537.36 CrKey/1.56.500000",
  "Viera TV": "Mozilla/5.0 (SMART-TV; Linux; Tizen 2.3) AppleWebKit/538.1 Viera/1.0 TV Safari/538.1",
  "HbbTV set-top box": "Mozilla/5.0 (HbbTV/1.5.1 (+PVR; Humax; HMS-1000S; 3.0.0); en)",
  "PlayStation 4":
    "Mozilla/5.0 (PlayStation 4 5.05) AppleWebKit/601.2 (KHTML, like Gecko)",
  "Xbox One": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox One) AppleWebKit/537.36 Edge/44.18363.8120",
  "Generic Android TV box":
    "Mozilla/5.0 (Linux; Android 10; Android TV) AppleWebKit/537.36 Chrome/74.0 Safari/537.36",
}
for (const [name, ua] of Object.entries(tvs)) {
  assert.equal(uaLooksLikeTv(ua), true, `${name} is a television`)
}

const notTvs: Record<string, string> = {
  "iPhone":
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  "Android phone":
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  "iPad":
    "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  "Windows laptop":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "MacBook Safari":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
  "Firefox on Linux":
    "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
  "Samsung phone (not TV!)":
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
}
for (const [name, ua] of Object.entries(notTvs)) {
  assert.equal(uaLooksLikeTv(ua), false, `${name} is not a television`)
}

assert.equal(uaLooksLikeTv(""), false, "an empty UA is not a television")

console.log("device: ok (18 assertions)")
