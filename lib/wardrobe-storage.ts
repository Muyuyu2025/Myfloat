// lib/wardrobe-storage.ts
// 角色衣柜：按角色 id 分。每个角色自带 3 件默认衣服；抽卡抽到的衣服只进该角色名下，只能该角色穿。
// 衣服实例 id 格式：`${outfitId}::${color}`，名字解析见 lib/gacha-pools.ts 的 resolveOutfitInstance。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const WARDROBE_KEY = "ai_phone_wardrobe_v1";

export const WARDROBE_UPDATED_EVENT = "wardrobe-updated";

/** 3 件默认衣服（每个角色开局自带）。 */
export const DEFAULT_OUTFIT_INSTANCES: string[] = [
  "default_shirt::经典",
  "default_hoodie::经典",
  "default_denim::经典",
];

registerKvMigration(WARDROBE_KEY);

type WardrobeMap = Record<string, string[]>;

function loadMap(): WardrobeMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = kvGet(WARDROBE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const map: WardrobeMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        map[key] = value.filter((item): item is string => typeof item === "string");
      }
    }
    return map;
  } catch {
    return {};
  }
}

function saveMap(map: WardrobeMap): void {
  kvSet(WARDROBE_KEY, JSON.stringify(map));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(WARDROBE_UPDATED_EVENT, { detail: map }));
  }
}

/** 该角色拥有的衣服实例（含 3 件默认）。 */
export function getOwnedOutfitInstances(characterId: string): string[] {
  const owned = loadMap()[characterId] ?? [];
  const merged = [...DEFAULT_OUTFIT_INSTANCES];
  for (const item of owned) {
    if (!merged.includes(item)) merged.push(item);
  }
  return merged;
}

/**
 * 按实际角色查衣柜：合并默认 3 件 + 以角色 id 存的 + 以该角色卡池 id（tags 里的 gacha:xxx）存的。
 * 抽卡抽到的衣服按卡池角色 id 存放，角色抽到后自动归到该角色名下。
 */
export function getOwnedOutfitsForCharacter(character: { id: string; tags?: string[] }): string[] {
  const map = loadMap();
  const merged = [...DEFAULT_OUTFIT_INSTANCES];
  const pushAll = (items: string[] | undefined) => {
    for (const item of items ?? []) {
      if (!merged.includes(item)) merged.push(item);
    }
  };
  pushAll(map[character.id]);
  for (const tag of character.tags ?? []) {
    if (tag.startsWith("gacha:")) pushAll(map[tag.slice("gacha:".length)]);
  }
  return merged;
}

export function hasOutfitInstance(characterId: string, instanceId: string): boolean {
  return getOwnedOutfitInstances(characterId).includes(instanceId);
}

/** 抽到的衣服进该角色衣柜。已拥有返回 false。 */
export function addOutfitInstance(characterId: string, instanceId: string): boolean {
  const map = loadMap();
  const owned = map[characterId] ?? [];
  if (owned.includes(instanceId) || DEFAULT_OUTFIT_INSTANCES.includes(instanceId)) return false;
  map[characterId] = [...owned, instanceId];
  saveMap(map);
  return true;
}
