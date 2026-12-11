// lib/gacha-storage.ts
// 抽卡记录 + 保底计数器 + 已读剧情记录。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const HISTORY_KEY = "ai_phone_gacha_history_v1";
const PITY_KEY = "ai_phone_gacha_pity_v1";
const READ_STORIES_KEY = "ai_phone_gacha_read_stories_v1";

registerKvMigration(HISTORY_KEY);
registerKvMigration(PITY_KEY);
registerKvMigration(READ_STORIES_KEY);

export type GachaHistoryEntry = {
  id: string;
  poolId: "role" | "outfit";
  rarity: 3 | 4 | 5;
  itemId: string;
  itemName: string;
  isNew: boolean;
  refundCoins: number;
  /** 抽到自己角色时的三件套奖励说明（如“好感 +5 · 获得约会装·樱粉”）。 */
  note?: string;
  createdAt: string;
};

export type GachaPity = { pityRole: number; pityOutfit: number };

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = kvGet(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadGachaHistory(): GachaHistoryEntry[] {
  const parsed = loadJson<GachaHistoryEntry[]>(HISTORY_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveGachaEntry(entry: Omit<GachaHistoryEntry, "id" | "createdAt">): GachaHistoryEntry {
  const full: GachaHistoryEntry = { ...entry, id: generateId("gacha"), createdAt: new Date().toISOString() };
  kvSet(HISTORY_KEY, JSON.stringify([full, ...loadGachaHistory()].slice(0, 500)));
  return full;
}

export function loadGachaPity(): GachaPity {
  const parsed = loadJson<GachaPity>(PITY_KEY, { pityRole: 0, pityOutfit: 0 });
  if (!parsed || typeof parsed !== "object") return { pityRole: 0, pityOutfit: 0 };
  return {
    pityRole: typeof parsed.pityRole === "number" ? parsed.pityRole : 0,
    pityOutfit: typeof parsed.pityOutfit === "number" ? parsed.pityOutfit : 0,
  };
}

export function saveGachaPity(pity: GachaPity): void {
  kvSet(PITY_KEY, JSON.stringify(pity));
}

export function loadReadStories(): string[] {
  const parsed = loadJson<string[]>(READ_STORIES_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function hasReadStory(cardId: string): boolean {
  return loadReadStories().includes(cardId);
}

/** 标记某张卡的剧情已读过。返回 true 表示首次读（可加好感）。 */
export function markStoryRead(cardId: string): boolean {
  const read = loadReadStories();
  if (read.includes(cardId)) return false;
  kvSet(READ_STORIES_KEY, JSON.stringify([...read, cardId]));
  return true;
}
