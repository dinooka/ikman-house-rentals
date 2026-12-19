/**
 * ikman.lk house-rental watcher -> Telegram notifications (HTML scraping)
 *
 * Setup:
 *   npm init -y
 *   npm i cheerio dotenv
 *   npm i -D tsx typescript @types/node
 *
 * .env:
 *   BOT_TOKEN=123456789:AAH...
 *   CHAT_ID=987654321
 *
 * Run (Node 18+):
 *   npx tsx check.ts
 */

import "dotenv/config";
import * as cheerio from "cheerio";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BOT_TOKEN = process.env.BOT_TOKEN?.trim() ?? "";
const CHAT_ID = process.env.CHAT_ID?.trim() ?? "";
const SEEN_FILE = fileURLToPath(new URL("./seen.json", import.meta.url));
const INTERVAL_MS = 5 * 60 * 1000; // keep >= 60s
const FETCH_TIMEOUT_MS = 20_000;

const BASE = "https://ikman.lk";
const PAGE_URL =
    "https://ikman.lk/en/ads/sri-lanka/house-rentals?sort=date&order=desc&buy_now=0&urgent=0&locations=1511,1541,1549,2151,2154&query=rent&type=for_rent&page=1&enum.bedrooms=2,3,4&money.price.minimum=55000&money.price.maximum=110000&enum.bathrooms=1,2";

// Your adblock rules, converted to CSS selectors (sponsored blocks to ignore)
const REMOVE_SELECTORS = [
    'li[class*="top-ads-container"]',
    '[class*="featured-ads-container"]',
];

const HEADERS: Record<string, string> = {
    "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml",
    "Accept-Language": "en-US,en;q=0.9",
};

interface Listing {
    id: string;
    link: string;
    title: string;
}

async function fetchListings(): Promise<Listing[]> {
    const response = await fetch(PAGE_URL, {
        headers: HEADERS,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    const html = await response.text();

    const $ = cheerio.load(html);

    // 1) Remove sponsored/featured blocks
    for (const sel of REMOVE_SELECTORS) $(sel).remove();

    // 2) Collect ad links (ikman ad URLs look like /en/ad/<slug>)
    const found = new Map<string, Listing>();
    $('a[href^="/en/ad/"]').each((_, el) => {
        const href = $(el).attr("href");
        if (!href) return;
        const path = href.split("?")[0];
        if (found.has(path)) return;
        const title =
            $(el).attr("title")?.trim() ||
            $(el).find("h2").first().text().trim() ||
            $(el).text().trim().slice(0, 80);
        found.set(path, { id: path, link: BASE + path, title });
    });

    if (found.size === 0) {
        console.warn(
            `Warning: 0 ads parsed (HTML length ${html.length}). The page may be blocking us or the markup changed.`
        );
    }
    return [...found.values()];
}

function loadSeen(): Set<string> | null {
    if (!existsSync(SEEN_FILE)) return null; // null = first run
    try {
        const value: unknown = JSON.parse(readFileSync(SEEN_FILE, "utf8"));
        if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) {
            throw new Error("seen.json must contain an array of strings");
        }
        return new Set(value);
    } catch (err) {
        console.error(
            `Could not read ${SEEN_FILE}:`,
            err instanceof Error ? err.message : err
        );
        return null;
    }
}

function saveSeen(seen: Set<string>): void {
    const temporaryFile = `${SEEN_FILE}.tmp`;
    writeFileSync(temporaryFile, JSON.stringify([...seen], null, 2));
    renameSync(temporaryFile, SEEN_FILE);
}

async function notify(text: string): Promise<void> {
    const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: CHAT_ID, text }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Telegram error: ${res.status} ${await res.text()}`);
}
let seen: Set<string> | null = loadSeen();

async function notifyNew(fresh: Listing[], known: Set<string>): Promise<void> {
    // Send in parallel; only mark an ad as seen if its message was delivered
    const results = await Promise.allSettled(
        fresh.map((l) => notify(`🏠 ${l.title}\n${l.link}`))
    );
    results.forEach((r, i) => {
        if (r.status === "fulfilled") {
            known.add(fresh[i].id);
            console.log("Notified:", fresh[i].link);
        } else {
            console.error("Notify failed:", fresh[i].link, r.reason);
        }
    });
}

async function checkOnce(): Promise<void> {
    const listings = await fetchListings();
    if (listings.length === 0) return; // blocked or markup changed: don't record an empty baseline

    if (seen === null) {
        // First run: record existing ads without notifying
        seen = new Set(listings.map((l) => l.id));
        console.log(`First run: recorded ${seen.size} existing ads.`);
    } else {
        await notifyNew(
            listings.filter((l) => !seen!.has(l.id)),
            seen
        );
    }
    saveSeen(seen);
}

async function tick(): Promise<void> {
    try {
        await checkOnce();
    } catch (err) {
        console.error("Error:", err instanceof Error ? err.message : err);
    }
    setTimeout(() => void tick(), INTERVAL_MS);
}

async function runOnce(): Promise<void> {
    try {
        await checkOnce();
    } catch (err) {
        console.error("Error:", err instanceof Error ? err.message : err);
        process.exitCode = 1;
    }
}

if (!BOT_TOKEN || !CHAT_ID) {
    console.error("BOT_TOKEN / CHAT_ID missing");
    process.exit(1);
}

if (process.env.RUN_ONCE === "true") {
    void runOnce(); // GitHub Actions: check once and exit
} else {
    console.log("Watcher started.");
    void tick(); // local: keep looping
}