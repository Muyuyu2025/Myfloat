// lib/gacha-pools.ts
// 抽卡卡池数据。星级按恋与深空：3 星／4 星／5 星。
// 每件衣服归属一个角色（只能该角色穿），有 2–3 个颜色款；抽到时随机一个颜色。
// 衣服外观参照恋与深空的衣服风格（配色、细节、质感），不直接搬原画素材。
// 池子分两层：静态 12 名新角色 + 18 件衣服（写死）；动态是用户自己的角色卡（运行时读库，统一算 4 星）
// 和自己角色的专属衣服（日常装 3 星、约会装/节日装 4 星）。
import type { Character } from "./character-types";
import { loadCharacters } from "./character-storage";
export type GachaRarity = 3 | 4 | 5;

export type GachaCharacterCard = {
  id: string;
  name: string;
  rarity: GachaRarity;
  persona: string;
};

export type GachaOutfitCard = {
  id: string;
  name: string;
  rarity: GachaRarity;
  /** 归属角色的卡池 id，只能该角色穿。 */
  characterId: string;
  colors: string[];
};

export const RARITY_META: Record<GachaRarity, { label: string; color: string; bg: string; refundRole: number; refundOutfit: number }> = {
  3: { label: "3星", color: "#3b82f6", bg: "#dbeafe", refundRole: 30, refundOutfit: 20 },
  4: { label: "4星", color: "#9333ea", bg: "#ede9fe", refundRole: 100, refundOutfit: 60 },
  5: { label: "5星", color: "#d97706", bg: "#fef3c7", refundRole: 300, refundOutfit: 200 },
};

export const GACHA_RATES: Record<GachaRarity, number> = { 3: 0.7, 4: 0.27, 5: 0.03 };
export const GACHA_PITY_ROLE = 60;
export const GACHA_PITY_OUTFIT = 50;

export const GACHA_CHARACTERS: GachaCharacterCard[] = [
  { id: "pool_aze", name: "阿泽", rarity: 3, persona: "阳光开朗的运动系学长，最爱晨跑和奶茶。" },
  { id: "pool_xiaoman", name: "小满", rarity: 3, persona: "元气满满的甜品店店员，笑起来有酒窝。" },
  { id: "pool_ache", name: "阿澈", rarity: 3, persona: "冷静寡言的图书管理员，偷偷喜欢推理小说。" },
  { id: "pool_nuonuo", name: "糯糯", rarity: 3, persona: "软萌宅女画手，家里堆满了手办。" },
  { id: "pool_shenxingyao", name: "沈星遥", rarity: 4, persona: "天才钢琴家，舞台上光芒万丈，私下却是个路痴。" },
  { id: "pool_luyihuai", name: "陆以淮", rarity: 4, persona: "温柔细心的外科医生，值班之余爱做甜点。" },
  { id: "pool_suwantang", name: "苏晚棠", rarity: 4, persona: "清冷孤傲的古风剑客，剑下从不留情，唯独对你心软。" },
  { id: "pool_jiangye", name: "江野", rarity: 4, persona: "玩世不恭的机车修理工，笑起来痞气十足。" },
  { id: "pool_bailu", name: "白鹭", rarity: 4, persona: "神神秘秘的占卜师，总能一语道破你的心事。" },
  { id: "pool_yuejian", name: "月见", rarity: 5, persona: "从月宫溜下来的兔耳少女，对人间的一切都好奇。" },
  { id: "pool_xinglan", name: "星澜", rarity: 5, persona: "年轻的星际舰长，指挥若定，唯独不会谈恋爱。" },
  { id: "pool_yeying", name: "夜樱", rarity: 5, persona: "暗夜里的吸血鬼大小姐，高贵冷艳，却偏爱甜食。" },
];

export const GACHA_OUTFITS: GachaOutfitCard[] = [
  { id: "outfit_shirt", name: "日常白衬衫", rarity: 3, characterId: "pool_aze", colors: ["月白", "浅蓝"] },
  { id: "outfit_sport", name: "运动套装", rarity: 3, characterId: "pool_aze", colors: ["活力橙", "薄荷绿"] },
  { id: "outfit_plaid", name: "格纹短裙", rarity: 3, characterId: "pool_xiaoman", colors: ["樱粉", "奶油黄"] },
  { id: "outfit_denim", name: "牛仔外套", rarity: 3, characterId: "pool_ache", colors: ["牛仔蓝", "烟灰"] },
  { id: "outfit_hoodie", name: "休闲卫衣", rarity: 3, characterId: "pool_nuonuo", colors: ["奶白", "蜜桃粉"] },
  { id: "outfit_floral", name: "碎花连衣裙", rarity: 3, characterId: "pool_shenxingyao", colors: ["樱粉", "天青"] },
  { id: "outfit_knit", name: "针织毛衣", rarity: 3, characterId: "pool_luyihuai", colors: ["燕麦", "雾紫"] },
  { id: "outfit_work", name: "工装裤", rarity: 3, characterId: "pool_jiangye", colors: ["卡其", "墨青"] },
  { id: "outfit_jk", name: "JK 制服", rarity: 4, characterId: "pool_xiaoman", colors: ["樱粉", "藏青"] },
  { id: "outfit_maid", name: "女仆装", rarity: 4, characterId: "pool_nuonuo", colors: ["纯白", "墨黑"] },
  { id: "outfit_butler", name: "执事西装", rarity: 4, characterId: "pool_luyihuai", colors: ["墨青", "酒红"] },
  { id: "outfit_hanfu", name: "汉服·青竹", rarity: 4, characterId: "pool_suwantang", colors: ["竹青", "月白"] },
  { id: "outfit_qipao", name: "旗袍·胭脂", rarity: 4, characterId: "pool_bailu", colors: ["胭脂红", "黛蓝"] },
  { id: "outfit_yukata", name: "浴衣·夏祭", rarity: 4, characterId: "pool_yuejian", colors: ["樱粉", "星空蓝"] },
  { id: "outfit_christmas", name: "圣诞装", rarity: 4, characterId: "pool_yeying", colors: ["圣诞红", "雪白"] },
  { id: "outfit_starry", name: "星空礼服", rarity: 5, characterId: "pool_shenxingyao", colors: ["星空紫", "银河蓝"] },
  { id: "outfit_moon", name: "月光和服", rarity: 5, characterId: "pool_yuejian", colors: ["月白", "樱粉"] },
  { id: "outfit_cloak", name: "暗夜斗篷", rarity: 5, characterId: "pool_yeying", colors: ["暗夜黑", "血红"] },
];

/** 3 件默认衣服（每个角色开局自带，不在卡池里）。 */
export const DEFAULT_OUTFITS: GachaOutfitCard[] = [
  { id: "default_shirt", name: "日常白衬衫", rarity: 3, characterId: "any", colors: ["经典"] },
  { id: "default_hoodie", name: "休闲卫衣", rarity: 3, characterId: "any", colors: ["经典"] },
  { id: "default_denim", name: "牛仔外套", rarity: 3, characterId: "any", colors: ["经典"] },
];

export function getPoolCharacter(poolId: string): GachaCharacterCard | undefined {
  return GACHA_CHARACTERS.find(card => card.id === poolId);
}

export function getOutfitCard(outfitId: string): GachaOutfitCard | undefined {
  return GACHA_OUTFITS.find(card => card.id === outfitId)
    ?? DEFAULT_OUTFITS.find(card => card.id === outfitId);
}

// ── 动态池：用户自己的角色卡 ──────────────────────────────────

/** 用户自己的角色卡：运行时从角色库读，统一算 4 星。卡 id 为 `own:${characterId}`。 */
export type OwnCharacterCard = {
  kind: "own";
  id: string;
  characterId: string;
  name: string;
  rarity: 4;
  persona: string;
  avatar: string | null;
};

/** 用户自己角色的专属衣服：卡 id 为 `own_outfit:${characterId}:${slot}`。 */
export type OwnOutfitCard = {
  kind: "own";
  id: string;
  characterId: string;
  characterName: string;
  name: string;
  rarity: 3 | 4;
  colors: string[];
};

/** 自己角色专属衣服的颜色款（写死）。 */
export const OWN_OUTFIT_COLORS: string[] = ["月白", "樱粉", "墨青"];

export const OWN_OUTFIT_SLOTS: { slot: "daily" | "date" | "festival"; suffix: string; rarity: 3 | 4 }[] = [
  { slot: "daily", suffix: "日常装", rarity: 3 },
  { slot: "date", suffix: "约会装", rarity: 4 },
  { slot: "festival", suffix: "节日装", rarity: 4 },
];

export function ownOutfitId(characterId: string, slot: string): string {
  return `own_outfit:${characterId}:${slot}`;
}

export function parseOwnOutfitId(outfitId: string): { characterId: string; slot: string } | null {
  if (!outfitId.startsWith("own_outfit:")) return null;
  const rest = outfitId.slice("own_outfit:".length);
  const sep = rest.lastIndexOf(":");
  if (sep <= 0) return null;
  return { characterId: rest.slice(0, sep), slot: rest.slice(sep + 1) };
}

/** 抽卡池里来的角色（tags 带 gacha:）不算“自己的角色卡”，只算用户自建/导入的角色。 */
export function isOwnCharacter(character: Character): boolean {
  return !(character.tags ?? []).some(tag => tag.startsWith("gacha:"));
}

export function getOwnCharacterCards(characters: Character[]): OwnCharacterCard[] {
  return characters.filter(isOwnCharacter).map(char => ({
    kind: "own",
    id: `own:${char.id}`,
    characterId: char.id,
    name: char.name,
    rarity: 4,
    persona: char.persona || "",
    avatar: char.avatar,
  }));
}

export function buildOwnOutfitCard(character: Character, slot: "daily" | "date" | "festival"): OwnOutfitCard {
  const def = OWN_OUTFIT_SLOTS.find(item => item.slot === slot) ?? OWN_OUTFIT_SLOTS[0];
  return {
    kind: "own",
    id: ownOutfitId(character.id, def.slot),
    characterId: character.id,
    characterName: character.name,
    name: `${character.name}的${def.suffix}`,
    rarity: def.rarity,
    colors: [...OWN_OUTFIT_COLORS],
  };
}

export function getOwnOutfitCards(characters: Character[]): OwnOutfitCard[] {
  const cards: OwnOutfitCard[] = [];
  for (const char of characters.filter(isOwnCharacter)) {
    for (const def of OWN_OUTFIT_SLOTS) cards.push(buildOwnOutfitCard(char, def.slot));
  }
  return cards;
}

export function getOwnOutfitCard(outfitId: string, characters: Character[]): OwnOutfitCard | undefined {
  const parsed = parseOwnOutfitId(outfitId);
  if (!parsed) return undefined;
  const char = characters.find(c => c.id === parsed.characterId);
  if (!char || !isOwnCharacter(char)) return undefined;
  const def = OWN_OUTFIT_SLOTS.find(item => item.slot === parsed.slot);
  if (!def) return undefined;
  return buildOwnOutfitCard(char, def.slot);
}

export type RoleCandidate = GachaCharacterCard | OwnCharacterCard;
export type OutfitCandidate = GachaOutfitCard | OwnOutfitCard;

/** 该星级的角色候选：静态 + 动态合并。自己的角色统一算 4 星，只进 4 星档。 */
export function getRoleCandidates(rarity: GachaRarity, ownCharacters: Character[]): RoleCandidate[] {
  const own = rarity === 4 ? getOwnCharacterCards(ownCharacters) : [];
  return [...GACHA_CHARACTERS.filter(card => card.rarity === rarity), ...own];
}

/** 该星级的衣服候选：静态 + 动态合并。自己角色的日常装 3 星、约会装/节日装 4 星。 */
export function getOutfitCandidates(rarity: GachaRarity, ownCharacters: Character[]): OutfitCandidate[] {
  const own = getOwnOutfitCards(ownCharacters).filter(card => card.rarity === rarity);
  return [...GACHA_OUTFITS.filter(card => card.rarity === rarity), ...own];
}

export type ResolvedOutfit = {
  outfitId: string;
  name: string;
  color: string;
  rarity: GachaRarity;
  characterId: string;
  characterName: string;
  isDefault: boolean;
};

/** 解析衣服实例 id（`${outfitId}::${color}`）为展示信息。自己角色的衣服按 own_outfit 解析。 */
export function resolveOutfitInstance(instanceId: string): ResolvedOutfit | null {
  const [outfitId, color] = instanceId.split("::");
  if (!outfitId) return null;
  const own = parseOwnOutfitId(outfitId);
  if (own) {
    const card = getOwnOutfitCard(outfitId, loadCharacters());
    if (!card) return null;
    return {
      outfitId,
      name: card.name,
      color: color || card.colors[0],
      rarity: card.rarity,
      characterId: card.characterId,
      characterName: card.characterName,
      isDefault: false,
    };
  }
  const card = getOutfitCard(outfitId);
  if (!card) return null;
  const characterName = card.characterId === "any"
    ? "通用"
    : getPoolCharacter(card.characterId)?.name ?? "角色";
  return {
    outfitId,
    name: card.name,
    color: color || card.colors[0],
    rarity: card.rarity,
    characterId: card.characterId,
    characterName,
    isDefault: DEFAULT_OUTFITS.some(item => item.id === outfitId),
  };
}

/** 按稀有度抽一张（不含保底）。 */
export function rollRarity(random: () => number = Math.random): GachaRarity {
  const roll = random();
  if (roll < GACHA_RATES[5]) return 5;
  if (roll < GACHA_RATES[5] + GACHA_RATES[4]) return 4;
  return 3;
}

/**
 * 分层抽：先按概率抽星级，再在该星级内均匀抽卡。
 * 保底到限强制 5 星（保底只针对 5 星，自己的角色是 4 星，不参与保底）。
 * forced 用于十连保底（最后一抽强制 4 星）；保底 5 星优先于 forced。
 * 返回该抽的星级与下一保底计数。
 */
export function rollDrawRarity(counter: number, limit: number, forced: GachaRarity | null, random: () => number = Math.random): { rarity: GachaRarity; nextCounter: number } {
  const rarity = counter + 1 >= limit ? 5 : forced ?? rollRarity(random);
  return { rarity, nextCounter: rarity === 5 ? 0 : counter + 1 };
}

export function pickRandom<T>(items: T[], random: () => number = Math.random): T {
  return items[Math.floor(random() * items.length)];
}
