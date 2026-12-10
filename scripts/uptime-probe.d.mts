import type { UptimeDoc } from "../src/lib/uptime.ts"

export declare function recordCheck(
  doc: UptimeDoc,
  name: string,
  ok: boolean,
  note?: string,
  date?: Date,
): { checks: number; fails: number; events?: [string, string?][] }

export declare function trimHistory(doc: UptimeDoc, date?: Date): void
