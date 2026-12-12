// lib/game-coins.ts
// 游戏金币（约会 / 直播间 / 抽卡共用）。独立货币，不动钱包（¥10000）。
import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const COINS_KEY = "ai_phone_game_coins_v1";
const DAILY_KEY = "ai_phone_game_coins_daily_v1";

export const GAME_COINS_UPDATED_EVENT = "game-coins-updated";
export const INITIAL_GAME_COINS = 1000;
export const DAILY_BONUS_COINS = 200;
export const GACHA_SINGLE_COST = 100;
export const GACHA_TEN_COST = 900;

registerKvMigration(COINS_KEY);
registerKvMigration(DAILY_KEY);

function normalizeCoins(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return INITIAL_GAME_COINS;
  return Math.max(0, Math.floor(n));
}

export function loadGameCoins(): number {
  if (typeof window === "undefined") return INITIAL_GAME_COINS;
  try {
    const raw = kvGet(COINS_KEY);
    if (!raw) {
      kvSet(COINS_KEY, String(INITIAL_GAME_COINS));
      return INITIAL_GAME_COINS;
    }
    return normalizeCoins(JSON.parse(raw));
  } catch {
    return INITIAL_GAME_COINS;
  }
}

export function saveGameCoins(balance: number): number {
  const next = normalizeCoins(balance);
  kvSet(COINS_KEY, JSON.stringify(next));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GAME_COINS_UPDATED_EVENT, { detail: next }));
  }
  return next;
}

/** 加金币（正数）或扣金币（负数）。余额不足返回 ok:false，不扣款。 */
export function changeGameCoins(delta: number): { ok: boolean; balance: number; error?: string } {
  const current = loadGameCoins();
  const next = current + delta;
  if (next < 0) return { ok: false, balance: current, error: "金币不足，去约会/直播赚金币" };
  return { ok: true, balance: saveGameCoins(next) };
}

/** 今天是否已领过抽卡页每日奖励。 */
export function hasClaimedDailyBonusToday(): boolean {
  if (typeof window === "undefined") return true;
  const raw = kvGet(DAILY_KEY);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { date?: string };
    return parsed.date === new Date().toDateString();
  } catch {
    return false;
  }
}

/** 领取每日奖励（+200）。已领过返回 ok:false。 */
export function claimDailyBonus(): { ok: boolean; balance: number } {
  if (hasClaimedDailyBonusToday()) return { ok: false, balance: loadGameCoins() };
  kvSet(DAILY_KEY, JSON.stringify({ date: new Date().toDateString() }));
  const result = changeGameCoins(DAILY_BONUS_COINS);
  return { ok: result.ok, balance: result.balance };
}
