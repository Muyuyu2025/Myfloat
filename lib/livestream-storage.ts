// lib/livestream-storage.ts
// 直播记录 + 关注列表 + 舰长列表。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const HISTORY_KEY = "ai_phone_livestream_history_v1";
const FOLLOW_KEY = "ai_phone_livestream_follows_v1";
const CAPTAIN_KEY = "ai_phone_livestream_captains_v1";

registerKvMigration(HISTORY_KEY);
registerKvMigration(FOLLOW_KEY);
registerKvMigration(CAPTAIN_KEY);

export type LiveGiftSummary = { giftId: string; count: number; coins: number };
export type LiveCaptainRecord = { tier: string; name: string; openedAt: string; expiresAt: string };
export type LiveScRecord = { amount: number; text: string };

export type LivestreamHistoryEntry = {
  id: string;
  mode: "host" | "guest";
  characterId: string;
  characterName: string;
  title: string;
  durationSec: number;
  danmakuCount: number;
  likeCount: number;
  giftsReceived: LiveGiftSummary[];
  captains: LiveCaptainRecord[];
  scMessages: LiveScRecord[];
  coinsEarned: number;
  affectionDelta: number;
  startedAt: string;
  endedAt: string;
};

export type LiveFollow = { characterId: string; characterName: string; followedAt: string };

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

export function loadLivestreamHistory(): LivestreamHistoryEntry[] {
  const parsed = loadJson<LivestreamHistoryEntry[]>(HISTORY_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveLivestreamHistory(entry: Omit<LivestreamHistoryEntry, "id" | "endedAt">): LivestreamHistoryEntry {
  const full: LivestreamHistoryEntry = { ...entry, id: generateId("live"), endedAt: new Date().toISOString() };
  kvSet(HISTORY_KEY, JSON.stringify([full, ...loadLivestreamHistory()].slice(0, 100)));
  return full;
}

export function loadLiveFollows(): LiveFollow[] {
  const parsed = loadJson<LiveFollow[]>(FOLLOW_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function isFollowing(characterId: string): boolean {
  return loadLiveFollows().some(item => item.characterId === characterId);
}

export function toggleLiveFollow(characterId: string, characterName: string): boolean {
  const current = loadLiveFollows();
  const exists = current.some(item => item.characterId === characterId);
  const next = exists
    ? current.filter(item => item.characterId !== characterId)
    : [{ characterId, characterName, followedAt: new Date().toISOString() }, ...current];
  kvSet(FOLLOW_KEY, JSON.stringify(next));
  return !exists;
}

export function loadLiveCaptains(): LiveCaptainRecord[] {
  const parsed = loadJson<LiveCaptainRecord[]>(CAPTAIN_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function addLiveCaptain(record: LiveCaptainRecord): void {
  kvSet(CAPTAIN_KEY, JSON.stringify([record, ...loadLiveCaptains()].slice(0, 100)));
}

/** 剩余天数（向上取整，过期为 0）。 */
export function captainDaysLeft(record: LiveCaptainRecord): number {
  const ms = new Date(record.expiresAt).getTime() - Date.now();
  return ms <= 0 ? 0 : Math.ceil(ms / (24 * 60 * 60 * 1000));
}
