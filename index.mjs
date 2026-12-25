import { chromium } from "playwright";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const URL_NEWS = process.env.NEWS_URL || "https://silverpalace.elementagames.com/fr-fr/news";
const WEBHOOK = process.env.DISCORD_WEBHOOK;
const FILE = "seen.json";
const IGNORE = /sanctions appliquées/i; // actus à ne pas poster
const MAX_MESSAGES = 3; // messages Discord max par actu
const MAX_CHARS = 3900; // caractères max par message (limite Discord : 4096)
const COLORS = { Infos: 0x1c2f9c, Annonces: 0xe0a030, Événements: 0x9b59b6 };

if (!WEBHOOK) throw new Error("Secret DISCORD_WEBHOOK manquant");

const id = (n) => `${n.date}|${n.title}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openList(page) {
  await page.goto(URL_NEWS, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("article").first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(3000);
}

const readList = (page) =>
  page.getByRole("article").evaluateAll((els) =>
    els.map((el, index) => ({
      index,
      title: el.querySelector("h3")?.textContent.trim() ?? "",
      date: el.querySelector("time")?.textContent.trim() ?? "",
      category: el.querySelector("time")?.nextElementSibling?.textContent.trim() ?? "",
      text: el.querySelector("p")?.textContent.trim() ?? "",
      image: el.querySelector("img")?.src ?? "",
    }))
  );

// Ouvre l'article et récupère son lien, ses lignes de texte et sa première image
async function readArticle(page, n) {
  await openList(page);
  const current = (await readList(page)).find((x) => id(x) === id(n));
  if (!current) throw new Error("article introuvable dans la liste");
  await page.getByRole("article").nth(current.index).click();
  await page.waitForURL(/newsDetail/, { timeout: 30000 });
  const url = page.url();

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () => {
      const a = document.querySelector("article");
      return a && (a.textContent.trim() || a.querySelector("img"));
    },
    null,
    { timeout: 60000 }
  );
  await page.waitForTimeout(2000);

  const content = await page.locator("article").first().evaluate((el) => ({
    image: el.querySelector("img")?.src ?? "",
    lines: [...el.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,tr")]
      .filter((b) => !b.parentElement.closest("li,tr"))
      .map((b) => ({
        heading: /^H\d$/.test(b.tagName),
        text: (b.tagName === "TR"
          ? [...b.cells].map((c) => c.textContent.trim()).join(" | ")
          : b.textContent
        ).replace(/\s+/g, " ").trim(),
      }))
      .filter((l) => l.text),
  }));
  return { url, ...content };
}

function format(lines, title) {
  lines = lines.filter(
    (l) => l.text !== title && !/^(détectives?\s*,|l'équipe de silver palace)$/i.test(l.text)
  );
  // Patch notes cumulés : on garde seulement la mise à jour la plus récente
  const updates = lines.flatMap((l, i) => (/^■ ?Contenu de la mise à jour/i.test(l.text) ? [i] : []));
  if (updates.length > 1) lines = lines.slice(updates[0], updates[1]);

  return lines.map(({ heading, text }) => {
    const t = text.replace(/([\\*_~`|])/g, "\\$1");
    if (t.startsWith("■")) return `\n### ${t.replace(/^■\s*/, "")}`;
    if (heading || t.startsWith("◇")) return `\n**${t.replace(/^◇\s*/, "")}**`;
    return t.replace(/^◆\s*/, "• ");
  });
}

function split(lines) {
  const parts = [""];
  for (const line of lines) {
    const l = line.slice(0, MAX_CHARS);
    if (parts.at(-1).length + l.length + 1 > MAX_CHARS) parts.push("");
    parts[parts.length - 1] += `${l}\n`;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

async function send(embed) {
  const res = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "Silver Palace FR",
      allowed_mentions: { parse: [] },
      embeds: [embed],
    }),
  });
  if (!res.ok) throw new Error(`Discord ${res.status} : ${await res.text()}`);
  await sleep(1500);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ locale: "fr-FR" });
  await openList(page);
  const news = (await readList(page)).filter((n) => n.title);
  if (!news.length) throw new Error("Aucune actu trouvée : la page a peut-être changé");

  const firstRun = !existsSync(FILE);
  const seen = new Set(firstRun ? [] : JSON.parse(readFileSync(FILE, "utf8")));
  const save = () => writeFileSync(FILE, JSON.stringify([...seen], null, 2) + "\n");

  let todo = news.filter((n) => !seen.has(id(n)) && !IGNORE.test(n.title));
  if (firstRun) {
    todo = todo.slice(0, 1); // 1er lancement : seulement la plus récente
    news.filter((n) => !todo.includes(n)).forEach((n) => seen.add(id(n)));
  }

  for (const n of todo.reverse()) {
    let url = URL_NEWS;
    let image = n.image;
    let parts = [];
    try {
      const article = await readArticle(page, n);
      url = article.url;
      parts = split(format(article.lines, n.title));
      if (!parts.length && article.image) image = article.image;
    } catch (e) {
      console.warn(`Contenu complet indisponible pour « ${n.title} » : ${e.message}`);
    }
    if (!parts.length) parts = [n.text === n.title ? "" : n.text];

    const cut = parts.length > MAX_MESSAGES;
    parts = parts.slice(0, MAX_MESSAGES);
    if (cut) parts[parts.length - 1] += `\n\n**[Lire la suite sur le site](${url})**`;

    for (const [i, description] of parts.entries()) {
      const first = i === 0;
      const last = i === parts.length - 1;
      await send({
        description,
        color: COLORS[n.category] ?? 0x1c2f9c,
        ...(first && { title: n.title.slice(0, 256), url }),
        ...(first && image.startsWith("http") && { image: { url: image } }),
        ...(last && { footer: { text: [n.category, n.date].filter(Boolean).join(" • ") || "Silver Palace" } }),
      });
      if (first) {
        seen.add(id(n));
        save();
      }
    }
    console.log(`Posté : ${n.title} (${parts.length} message(s))`);
  }
  save();
  console.log(`${news.length} actus lues, ${todo.length} postée(s)`);
} finally {
  await browser.close();
}
