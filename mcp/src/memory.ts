import fs from "node:fs";
import path from "node:path";

export function resolveMemoryDir(): string {
  const configured = process.env.COPYTRADE_MEMORY_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(process.cwd(), "..", "memory");
}

function safeRead(filePath: string): string {
  if (!fs.existsSync(filePath)) return "";
  return fs.readFileSync(filePath, "utf8");
}

export function readMemorySnapshot(memoryDir: string) {
  const plansDir = path.join(memoryDir, "plans");
  const activePlans: Record<string, string> = {};

  if (fs.existsSync(plansDir)) {
    for (const file of fs.readdirSync(plansDir)) {
      if (!file.endsWith(".md")) continue;
      const id = file.replace(/\.md$/, "");
      activePlans[id] = safeRead(path.join(plansDir, file));
    }
  }

  return {
    paused: fs.existsSync(path.join(memoryDir, "PAUSE")),
    tradingStyle: safeRead(path.join(memoryDir, "trading-style.md")),
    lessonsLearned: safeRead(path.join(memoryDir, "lessons-learned.md")),
    watchlist: safeRead(path.join(memoryDir, "watchlist.md")),
    activePlans,
  };
}

export function upsertPositionPlan(
  memoryDir: string,
  positionId: string,
  content: string,
): { path: string } {
  if (!/^[a-zA-Z0-9_-]+$/.test(positionId)) {
    throw new Error("Invalid position_id format.");
  }
  if (!/counter-thesis/i.test(content)) {
    throw new Error("Position plan must include a 1-line Counter-Thesis section.");
  }
  const plansDir = path.join(memoryDir, "plans");
  fs.mkdirSync(plansDir, { recursive: true });
  const target = path.join(plansDir, `${positionId}.md`);
  fs.writeFileSync(target, content, "utf8");
  return { path: target };
}

export function archiveClosedTrade(params: {
  memoryDir: string;
  positionId: string;
  closedDate: string; // YYYY-MM-DD
  evaluationMarkdown: string;
}): { archivedPath: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.closedDate)) {
    throw new Error("closedDate must be YYYY-MM-DD.");
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(params.positionId)) {
    throw new Error("Invalid position_id format.");
  }

  const month = params.closedDate.slice(0, 7);
  const src = path.join(params.memoryDir, "plans", `${params.positionId}.md`);
  const destDir = path.join(params.memoryDir, "journal", month);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, `${params.closedDate}-${params.positionId}.md`);

  const existing = safeRead(src);
  const combined = existing
    ? `${existing.trimEnd()}\n\n${params.evaluationMarkdown.trim()}\n`
    : `${params.evaluationMarkdown.trim()}\n`;

  fs.writeFileSync(dest, combined, "utf8");
  if (fs.existsSync(src)) {
    fs.unlinkSync(src);
  }
  return { archivedPath: dest };
}

export function appendLessonLearned(params: {
  memoryDir: string;
  date: string;
  tag: string;
  rootCause: string;
  rule: string;
}): { warning?: string } {
  const filePath = path.join(params.memoryDir, "lessons-learned.md");
  const current = safeRead(filePath);
  const row = `| ${params.date} | \`${params.tag}\` | ${params.rootCause} | ${params.rule} |`;

  const existingRows = current
    .split("\n")
    .filter((line) => line.startsWith("|") && !line.includes("---") && !line.includes("Tanggal") && !line.includes("#EXAMPLE"));

  const next = `${current.trimEnd()}\n${row}\n`;
  fs.writeFileSync(filePath, next, "utf8");

  if (existingRows.length + 1 > 20) {
    return { warning: "lessons-learned.md exceeded 20 active rules; please consolidate older entries." };
  }
  return {};
}

export interface WatchlistItem {
  symbolBias: string;
  source: string;
  status: string;
  trigger: string;
  invalidation: string;
  expireAt: string;
}

const DEFAULT_WATCHLIST_HEADER = [
  "# Active Watchlist (Pre-Trade / Menunggu Konfirmasi)",
  "",
  "> **Aturan:** Maksimal **3 kandidat aktif** agar tetap fokus dan anti-bloat.",
  "> - Hanya ubah file ini saat ada **kandidat baru**, **perubahan fase** (mis. *menunggu IDM sweep* → *swept, waiting H1 close*), atau **expired/dibatalkan**.",
  "> - **Wajib TTL:** Setiap kandidat wajib punya batas waktu (`expireAt`, mis. 4–6 jam). Jika lewat dan tidak confirm → hapus dari tabel.",
  "> - Begitu posisi benar-benar terbuka, pindahkan konteksnya ke `memory/plans/<position_id>.md`.",
  "",
  "| Symbol / Bias | Sumber | Status / Fase | If–Then Trigger | Invalidation | Expire (WIB) |",
  "| :--- | :--- | :--- | :--- | :--- | :--- |",
].join("\n");

function sanitizeWatchlistCell(value: string, field: string): string {
  const cleaned = value.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
  if (!cleaned) {
    throw new Error(`Watchlist item field cannot be empty: ${field}`);
  }
  return cleaned;
}

export function updateWatchlist(
  memoryDir: string,
  items: WatchlistItem[],
): { path: string; count: number } {
  if (items.length > 3) {
    throw new Error("Watchlist cannot exceed 3 active items.");
  }

  fs.mkdirSync(memoryDir, { recursive: true });
  const filePath = path.join(memoryDir, "watchlist.md");
  const current = safeRead(filePath);

  let header = DEFAULT_WATCHLIST_HEADER;
  const lines = current.split(/\r?\n/);
  const sepIndex = lines.findIndex((line) => /^\|\s*:?---/.test(line.trim()));
  if (sepIndex > 0 && lines[sepIndex - 1]?.includes("Symbol / Bias")) {
    header = lines.slice(0, sepIndex + 1).join("\n");
  }

  const rows =
    items.length === 0
      ? ["| *(kosong)* | — | — | — | — | — |"]
      : items.map(
          (item) =>
            `| ${sanitizeWatchlistCell(item.symbolBias, "symbolBias")} | ${sanitizeWatchlistCell(item.source, "source")} | ${sanitizeWatchlistCell(item.status, "status")} | ${sanitizeWatchlistCell(item.trigger, "trigger")} | ${sanitizeWatchlistCell(item.invalidation, "invalidation")} | ${sanitizeWatchlistCell(item.expireAt, "expireAt")} |`,
        );

  fs.writeFileSync(filePath, `${header}\n${rows.join("\n")}\n`, "utf8");
  return { path: filePath, count: items.length };
}

