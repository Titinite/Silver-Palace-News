import { chromium } from "playwright";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const URL_NEWS = process.env.NEWS_URL || "https://silverpalace.elementagames.com/fr-fr/news";
const WEBHOOK = process.env.DISCORD_WEBHOOK;
const FILE = "seen.json";
const IGNORE = /sanctions appliquées/i; // actus à ne pas poster

if (!WEBHOOK) throw new Error("Secret DISCORD_WEBHOOK manquant");

const browser = await chromium.launch();
let news;
try {
  const page = await browser.newPage({ locale: "fr-FR" });
  await page.goto(URL_NEWS, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("article").first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(3000);
  news = await page.getByRole("article").evaluateAll((els) =>
    els.map((el) => ({
      title: el.querySelector("h3")?.textContent.trim() ?? "",
      date: el.querySelector("time")?.textContent.trim() ?? "",
      text: el.querySelector("p")?.textContent.trim() ?? "",
      image: el.querySelector("img")?.src ?? "",
    }))
  );
} finally {
  await browser.close();
}

news = news.filter((n) => n.title);
if (!news.length) throw new Error("Aucune actu trouvée : la page a peut-être changé");

const id = (n) => `${n.date}|${n.title}`;
const firstRun = !existsSync(FILE);
const seen = new Set(firstRun ? [] : JSON.parse(readFileSync(FILE, "utf8")));
const save = () => writeFileSync(FILE, JSON.stringify([...seen], null, 2) + "\n");

let todo = news.filter((n) => !seen.has(id(n)) && !IGNORE.test(n.title));
if (firstRun) {
  todo = todo.slice(0, 1); // 1er lancement : seulement la plus récente
  news.filter((n) => !todo.includes(n)).forEach((n) => seen.add(id(n)));
}

for (const n of todo.reverse()) {
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Silver Palace FR",
      allowed_mentions: { parse: [] },
      embeds: [{
        title: n.title.slice(0, 256),
        url: URL_NEWS,
        description: n.text.slice(0, 2000),
        color: 0x1c2f9c,
        footer: { text: n.date || "Silver Palace" },
        ...(n.image.startsWith("http") && { image: { url: n.image } }),
      }],
    }),
  });
  if (!res.ok) throw new Error(`Discord ${res.status} : ${await res.text()}`);
  seen.add(id(n));
  save();
  console.log("Posté :", n.title);
  await new Promise((r) => setTimeout(r, 1500));
}
save();
console.log(`${news.length} actus lues, ${todo.length} postée(s)`);
