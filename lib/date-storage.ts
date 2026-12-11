// lib/date-storage.ts
// 约会历史 + 邀约冷却。邀约规则：好感度 ≥50 同意（10% 概率“今天有事”拒绝），<50 直接拒绝；
// 被拒绝后该角色 1 天内不能再约（只影响该角色）。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const HISTORY_KEY = "ai_phone_date_history_v1";
const COOLDOWN_KEY = "ai_phone_date_cooldown_v1";

export const DATE_INVITE_MIN_AFFECTION = 50;
export const DATE_REFUSE_CHANCE = 0.1;
export const DATE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const DATE_MAX_PER_DAY = 2;

registerKvMigration(HISTORY_KEY);
registerKvMigration(COOLDOWN_KEY);

export type DateHistoryEntry = {
  id: string;
  characterId: string;
  characterName: string;
  spotId: string;
  outfitId: string;
  rounds: number;
  gifts: number;
  affectionDelta: number;
  endingUnlocked: boolean;
  coinsEarned: number;
  createdAt: string;
};

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadDateHistory(): DateHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = kvGet(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DateHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveDateHistory(entry: Omit<DateHistoryEntry, "id" | "createdAt">): DateHistoryEntry {
  const full: DateHistoryEntry = {
    ...entry,
    id: generateId("date"),
    createdAt: new Date().toISOString(),
  };
  kvSet(HISTORY_KEY, JSON.stringify([full, ...loadDateHistory()].slice(0, 200)));
  return full;
}

type CooldownMap = Record<string, number>;

function loadCooldowns(): CooldownMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = kvGet(COOLDOWN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const map: CooldownMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
}

/** 该角色是否还在拒绝冷却期内。返回剩余毫秒，0 表示可以邀约。 */
export function getInviteCooldownRemainingMs(characterId: string): number {
  const until = loadCooldowns()[characterId] ?? 0;
  return Math.max(0, until - Date.now());
}

export function setInviteCooldown(characterId: string): void {
  const map = loadCooldowns();
  map[characterId] = Date.now() + DATE_COOLDOWN_MS;
  kvSet(COOLDOWN_KEY, JSON.stringify(map));
}

/** 今天已经和该角色约过几次（按本地日期算）。 */
export function countDatesToday(characterId: string): number {
  const today = new Date().toDateString();
  return loadDateHistory().filter(entry =>
    entry.characterId === characterId &&
    new Date(entry.createdAt).toDateString() === today
  ).length;
}
