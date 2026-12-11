/**
 * Rewrite public/data/channels.json in the compact wire format
 * (see src/lib/iptv/normalize.ts). data:sync already writes compact;
 * this rewrites a catalog produced by an older build, in place.
 *
 *   npx tsx scripts/compact-catalog.ts
 */
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { compactChannel, type ShippedChannel } from "../src/lib/iptv/normalize.ts"
import type { Channel } from "../src/lib/iptv/types.ts"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const file = path.join(ROOT, "public/data/channels.json")
const before = (await readFile(file, "utf8")).length
const doc = JSON.parse(await readFile(file, "utf8")) as { channels: ShippedChannel[] }
const channels = doc.channels.map((channel) => compactChannel(channel as Channel))
await writeFile(file, JSON.stringify({ ...doc, channels }))
const after = (await readFile(file, "utf8")).length
console.log(`channels.json ${(before / 1048576).toFixed(2)} MB → ${(after / 1048576).toFixed(2)} MB (${channels.length} records)`)
