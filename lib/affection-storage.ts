// lib/affection-storage.ts
// 角色好感度（约会 / 直播间共用同一份）。0–100，初始 10。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const AFFECTION_KEY = "ai_phone_affection_v1";

export const AFFECTION_UPDATED_EVENT = "affection-updated";
export const DEFAULT_AFFECTION = 10;
export const MAX_AFFECTION = 100;

registerKvMigration(AFFECTION_KEY);

type AffectionMap = Record<string, number>;

function loadMap(): AffectionMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = kvGet(AFFECTION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const map: AffectionMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        map[key] = Math.max(0, Math.min(MAX_AFFECTION, Math.floor(value)));
      }
    }
    return map;
  } catch {
    return {};
  }
}

function saveMap(map: AffectionMap): void {
  kvSet(AFFECTION_KEY, JSON.stringify(map));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AFFECTION_UPDATED_EVENT, { detail: map }));
  }
}

export function getAffection(characterId: string): number {
  return loadMap()[characterId] ?? DEFAULT_AFFECTION;
}

/** 好感度变化（可正可负）， clamp 到 0–100，返回变化后的值。 */
export function changeAffection(characterId: string, delta: number): number {
  const map = loadMap();
  const next = Math.max(0, Math.min(MAX_AFFECTION, (map[characterId] ?? DEFAULT_AFFECTION) + delta));
  map[characterId] = next;
  saveMap(map);
  return next;
}

export function setAffection(characterId: string, value: number): number {
  const map = loadMap();
  const next = Math.max(0, Math.min(MAX_AFFECTION, Math.floor(value)));
  map[characterId] = next;
  saveMap(map);
  return next;
}
