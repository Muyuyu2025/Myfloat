// components/gacha/gacha-app.tsx
// 抽卡 App：星级按恋与深空（3 星／4 星／5 星），卡分角色卡和衣服卡，
// 每张卡都有恋爱剧情（恋与制作人式），纯文字版和选项版两种模式都保留、用户自选。
// 视觉身份：扭蛋机，薰衣草紫 + 金色星光（styles/cute-apps.css）。
import { useEffect, useState } from "react";
import { ChevronLeft, Coins, Gift, Sparkles, Star, BookOpen, Check } from "lucide-react";
import { GACHA_ICON } from "@/lib/cute-icon-images";
import { loadCharacters, createCharacter, saveCharacters } from "@/lib/character-storage";
import type { Character } from "@/lib/character-types";
import { changeAffection } from "@/lib/affection-storage";
import {
  loadGameCoins,
  changeGameCoins,
  hasClaimedDailyBonusToday,
  claimDailyBonus,
  GACHA_SINGLE_COST,
  GACHA_TEN_COST,
  GAME_COINS_UPDATED_EVENT,
} from "@/lib/game-coins";
import { addOutfitInstance, getOwnedOutfitsForCharacter } from "@/lib/wardrobe-storage";
import {
  GACHA_CHARACTERS,
  GACHA_OUTFITS,
  GACHA_PITY_ROLE,
  GACHA_PITY_OUTFIT,
  RARITY_META,
  rollDrawRarity,
  pickRandom,
  getPoolCharacter,
  getOutfitCard,
  getOwnCharacterCards,
  getOwnOutfitCards,
  getRoleCandidates,
  getOutfitCandidates,
  isOwnCharacter,
  resolveOutfitInstance,
  type GachaRarity,
  type GachaCharacterCard,
} from "@/lib/gacha-pools";
import { getGachaStory, getStoryIdForCard, type GachaStory } from "@/lib/gacha-stories";
import {
  loadGachaHistory,
  saveGachaEntry,
  loadGachaPity,
  saveGachaPity,
  hasReadStory,
  markStoryRead,
  type GachaHistoryEntry,
} from "@/lib/gacha-storage";

type PoolId = "role" | "outfit";
type View = "home" | "reveal" | "story" | "collection";

type DrawResult = {
  poolId: PoolId;
  rarity: GachaRarity;
  itemId: string;
  itemName: string;
  characterName: string;
  color?: string;
  isNew: boolean;
  refundCoins: number;
  /** 抽到的是用户自己的角色卡/衣服。 */
  isOwn?: boolean;
  /** 抽到自己角色时的三件套奖励说明。 */
  note?: string;
  /** 抽到自己角色时用的头像（有头像时显示头像）。 */
  avatar?: string | null;
};

/** 星级显示：实心星数 = 星级，空星变淡，档位一眼能分清。 */
function Stars({ rarity }: { rarity: GachaRarity }) {
  return (
    <>
      <span>{"★".repeat(rarity)}</span>
      {rarity < 5 ? <span className="ca-stars-empty">{"☆".repeat(5 - rarity)}</span> : null}
    </>
  );
}

/** 角色池图标：粉紫扭蛋胶囊 + 金色爱心徽章，和扭蛋机身份一套。 */
function RolePoolIcon() {
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
      <defs>
        <linearGradient id="caPoolRoleTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c4b5fd" />
          <stop offset="100%" stopColor="#9b7ed9" />
        </linearGradient>
        <linearGradient id="caPoolRoleBottom" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffb3cd" />
          <stop offset="100%" stopColor="#ff7ba9" />
        </linearGradient>
        <linearGradient id="caPoolGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fcd34d" />
          <stop offset="100%" stopColor="#e9a13b" />
        </linearGradient>
      </defs>
      <path d="M7 24a15 15 0 0 0 30 0Z" fill="url(#caPoolRoleBottom)" />
      <path d="M7 24a15 15 0 0 1 30 0Z" fill="url(#caPoolRoleTop)" />
      <rect x="7" y="22.6" width="30" height="2.8" fill="#fff7ed" />
      <ellipse cx="15.5" cy="15" rx="5" ry="3.2" fill="#ffffff" opacity="0.55" transform="rotate(-28 15.5 15)" />
      <path d="M39.5 5.5l1.5 3.6 3.6 1.5-3.6 1.5-1.5 3.6-1.5-3.6-3.6-1.5 3.6-1.5Z" fill="url(#caPoolGold)" />
      <circle cx="35" cy="35" r="8.6" fill="url(#caPoolGold)" stroke="#ffffff" strokeWidth="2.2" />
      <path d="M35 39.2s-4.6-2.9-4.6-5.9c0-1.7 1.3-2.9 2.8-2.9 0.8 0 1.4 0.4 1.8 1 0.4-0.6 1-1 1.8-1 1.5 0 2.8 1.2 2.8 2.9 0 3-4.6 5.9-4.6 5.9Z" fill="#fff7ed" />
    </svg>
  );
}

/** 服装池图标：金色衣架 + 薰衣草小裙子 + 粉色蝴蝶结。 */
function OutfitPoolIcon() {
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
      <defs>
        <linearGradient id="caPoolDress" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ddd6fe" />
          <stop offset="55%" stopColor="#b79ced" />
          <stop offset="100%" stopColor="#9b7ed9" />
        </linearGradient>
        <linearGradient id="caPoolGold2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fcd34d" />
          <stop offset="100%" stopColor="#e9a13b" />
        </linearGradient>
      </defs>
      <path d="M24 13.5V11a3.4 3.4 0 1 1 3.4-3.4" fill="none" stroke="#e9a13b" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M24 13.5 10.5 21.5a2 2 0 0 0 1 3.7h25a2 2 0 0 0 1-3.7Z" fill="none" stroke="#e9a13b" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M19.5 17.5c1.4 1.6 7.6 1.6 9 0l1.2 6.2 4.8 13.6c.3 1-.4 2-1.5 2H15c-1.1 0-1.8-1-1.5-2l4.8-13.6Z" fill="url(#caPoolDress)" />
      <path d="M14.2 36.6c3.2 1.8 6.4 2.7 9.8 2.7s6.6-.9 9.8-2.7l.7 2c.3 1-.4 2-1.5 2H15c-1.1 0-1.8-1-1.5-2Z" fill="url(#caPoolGold2)" opacity="0.9" />
      <path d="M24 25.5 18.8 22.6c-.9-.5-2 .2-2 1.3v2.6c0 1.1 1.1 1.8 2 1.3Z" fill="#ff7ba9" />
      <path d="M24 25.5l5.2-2.9c.9-.5 2 .2 2 1.3v2.6c0 1.1-1.1 1.8-2 1.3Z" fill="#ff7ba9" />
      <circle cx="24" cy="25.5" r="1.9" fill="#ff5c8a" />
      <path d="M8.5 8.5l1.1 2.7 2.7 1.1-2.7 1.1L8.5 16.1 7.4 13.4 4.7 12.3l2.7-1.1Z" fill="url(#caPoolGold2)" />
    </svg>
  );
}

function findCharacterByPoolId(poolId: string): Character | undefined {
  return loadCharacters().find(char => (char.tags ?? []).includes(`gacha:${poolId}`));
}

export function GachaApp({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<View>("home");
  const [pool, setPool] = useState<PoolId>("role");
  const [coins, setCoins] = useState<number>(() => loadGameCoins());
  const [dailyClaimed, setDailyClaimed] = useState<boolean>(() => hasClaimedDailyBonusToday());
  const [pity, setPity] = useState(() => loadGachaPity());
  const [results, setResults] = useState<DrawResult[]>([]);
  const [history, setHistory] = useState<GachaHistoryEntry[]>(() => loadGachaHistory().slice(0, 20));
  const [notice, setNotice] = useState<string | null>(null);
  const [story, setStory] = useState<{ story: GachaStory; cardName: string } | null>(null);
  const [storyMode, setStoryMode] = useState<"text" | "choice">("text");
  const [choiceStep, setChoiceStep] = useState(0);
  const [choiceOutcomes, setChoiceOutcomes] = useState<string[]>([]);
  const [collectionTab, setCollectionTab] = useState<"role" | "outfit">("role");
  const [characters, setCharacters] = useState<Character[]>(() => loadCharacters());

  useEffect(() => {
    const onCoins = () => setCoins(loadGameCoins());
    window.addEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
    return () => window.removeEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  function refreshAll() {
    setCoins(loadGameCoins());
    setPity(loadGachaPity());
    setHistory(loadGachaHistory().slice(0, 20));
    setCharacters(loadCharacters());
    setDailyClaimed(hasClaimedDailyBonusToday());
  }

  /**
   * 分层抽：先按概率抽星级（保底到限强制 5 星），再在该星级内均匀抽卡。
   * 角色池 = 静态 12 名 + 自己的角色卡（统一 4 星）；服装池 = 静态 18 件 + 自己角色的专属衣服。
   * forced 用于十连保底（最后一抽强制 4 星）；保底 5 星优先于 forced。
   */
  function drawSingle(poolId: PoolId, pityState: { pityRole: number; pityOutfit: number }, forcedRarity: GachaRarity | null = null): { result: DrawResult; pity: { pityRole: number; pityOutfit: number } } {
    const limit = poolId === "role" ? GACHA_PITY_ROLE : GACHA_PITY_OUTFIT;
    const counter = poolId === "role" ? pityState.pityRole : pityState.pityOutfit;
    const { rarity, nextCounter } = rollDrawRarity(counter, limit, forcedRarity);
    const nextPity = poolId === "role" ? { ...pityState, pityRole: nextCounter } : { ...pityState, pityOutfit: nextCounter };
    const result = materializeDraw(poolId, rarity, loadCharacters());
    saveGachaEntry({
      poolId, rarity, itemId: result.itemId,
      itemName: poolId === "role" && result.isOwn ? `自己的${result.itemName}` : result.color ? `${result.characterName}·${result.itemName}·${result.color}` : result.itemName,
      isNew: result.isNew, refundCoins: result.refundCoins, note: result.note,
    });
    if (result.refundCoins > 0) changeGameCoins(result.refundCoins);
    return { result, pity: nextPity };
  }

  /** 在已定星级内均匀抽一张并落袋（建卡 / 进衣柜 / 好感奖励）。不写历史、不返金币，由 drawSingle 统一处理。 */
  function materializeDraw(poolId: PoolId, rarity: GachaRarity, allCharacters: Character[]): DrawResult {
    if (poolId === "role") {
      const item = pickRandom(getRoleCandidates(rarity, allCharacters));
      if ("kind" in item) {
        // 抽到了自己的角色卡：不重复建卡，奖励三件套——专属恋爱剧情（按模板随时可看）+ 好感 +5 + 一件专属衣服。
        const char = allCharacters.find(c => c.id === item.characterId);
        if (!char) return materializeStaticRole(pickRandom(GACHA_CHARACTERS.filter(c => c.rarity === rarity)));
        changeAffection(char.id, 5);
        const outfit = pickRandom(getOwnOutfitCards([char]));
        const color = pickRandom(outfit.colors);
        const added = addOutfitInstance(char.id, `${outfit.id}::${color}`);
        const refund = added ? 0 : RARITY_META[outfit.rarity].refundOutfit;
        const note = added
          ? `好感 +5 · 获得${outfit.name}·${color}`
          : `好感 +5 · ${outfit.name}·${color}已有，返还 ${refund} 金币`;
        return { poolId, rarity, itemId: item.id, itemName: char.name, characterName: char.name, isNew: false, refundCoins: refund, isOwn: true, note, avatar: char.avatar };
      }
      return materializeStaticRole(item);
    }
    const item = pickRandom(getOutfitCandidates(rarity, allCharacters));
    const color = pickRandom(item.colors);
    const added = addOutfitInstance(item.characterId, `${item.id}::${color}`);
    const refund = added ? 0 : RARITY_META[item.rarity].refundOutfit;
    const characterName = "kind" in item ? item.characterName : getPoolCharacter(item.characterId)?.name ?? "角色";
    return { poolId, rarity, itemId: item.id, itemName: item.name, characterName, color, isNew: added, refundCoins: refund, isOwn: "kind" in item };
  }

  function materializeStaticRole(card: GachaCharacterCard): DrawResult {
    const existing = findCharacterByPoolId(card.id);
    if (existing) {
      return { poolId: "role", rarity: card.rarity, itemId: card.id, itemName: card.name, characterName: card.name, isNew: false, refundCoins: RARITY_META[card.rarity].refundRole };
    }
    const created = createCharacter({
      name: card.name,
      avatar: null,
      persona: card.persona,
      personality: card.persona,
      tags: [`gacha:${card.id}`],
    });
    saveCharacters([...loadCharacters(), created]);
    return { poolId: "role", rarity: card.rarity, itemId: card.id, itemName: card.name, characterName: card.name, isNew: true, refundCoins: 0 };
  }

  function doDraw(count: 1 | 10) {
    const cost = count === 1 ? GACHA_SINGLE_COST : GACHA_TEN_COST;
    const paid = changeGameCoins(-cost);
    if (!paid.ok) {
      setNotice(paid.error || "金币不足，去约会/直播赚金币。");
      return;
    }
    setCoins(paid.balance);
    let pityState = loadGachaPity();
    const drawn: DrawResult[] = [];
    for (let i = 0; i < count; i++) {
      // 十连保底：最后一抽若前面一张 4 星以上都没有，强制 4 星（正好 10 张，不多给）。
      const forced = count === 10 && i === 9 && !drawn.some(d => d.rarity >= 4) ? 4 as GachaRarity : null;
      const { result, pity: next } = drawSingle(pool, pityState, forced);
      pityState = next;
      drawn.push(result);
    }
    saveGachaPity(pityState);
    setResults(drawn);
    setView("reveal");
    refreshAll();
  }

  function openStory(cardId: string, cardName: string) {
    const found = getGachaStory(cardId);
    if (!found) {
      setNotice("这张卡还没有恋爱剧情。");
      return;
    }
    setStory({ story: found, cardName });
    setStoryMode("text");
    setChoiceStep(0);
    setChoiceOutcomes([]);
    setView("story");
  }

  function finishStory() {
    if (!story) return;
    const firstRead = markStoryRead(story.story.cardId);
    if (firstRead) {
      // 看完剧情该卡好感 +1（只加一次）：找卡对应的角色
      const cardId = story.story.cardId;
      let target: Character | undefined;
      if (cardId.startsWith("own:")) {
        target = loadCharacters().find(c => c.id === cardId.slice(4));
      } else {
        const card = getPoolCharacter(cardId) ?? getOutfitCard(cardId);
        const poolCharId = getPoolCharacter(cardId)?.id ?? (card && "characterId" in card ? card.characterId : undefined);
        if (poolCharId) target = findCharacterByPoolId(poolCharId);
      }
      if (target) {
        changeAffection(target.id, 1);
        setNotice(`${target.name} 好感 +1（看完剧情奖励）`);
      }
    }
    setStory(null);
    setView("home");
    refreshAll();
  }

  function chooseStoryOption(outcome: string) {
    setChoiceOutcomes(prev => [...prev, outcome]);
    setChoiceStep(prev => prev + 1);
  }

  const ownedRoleCards = characters.filter(char => (char.tags ?? []).some(tag => tag.startsWith("gacha:")));
  // 抽到过的自己角色卡（角色池出过 own: 记录的角色）
  const drawnOwnRoleIds = new Set(
    loadGachaHistory()
      .filter(entry => entry.poolId === "role" && entry.itemId.startsWith("own:"))
      .map(entry => entry.itemId.slice(4)),
  );
  const drawnOwnCharacters = characters.filter(char => isOwnCharacter(char) && drawnOwnRoleIds.has(char.id));
  // 全部角色名下的衣服（静态池角色按 gacha: 标签归并，自己角色按角色 id）
  const ownedOutfits: { instanceId: string; characterName: string }[] = [];
  const seenOutfits = new Set<string>();
  for (const char of characters) {
    for (const instanceId of getOwnedOutfitsForCharacter(char)) {
      const resolved = resolveOutfitInstance(instanceId);
      if (resolved && !resolved.isDefault && !seenOutfits.has(instanceId)) {
        seenOutfits.add(instanceId);
        ownedOutfits.push({ instanceId, characterName: resolved.characterName });
      }
    }
  }
  const ownCharacters = characters.filter(isOwnCharacter);
  const ownOutfitCards = getOwnOutfitCards(ownCharacters);

  return (
    <div className="ca-app ca-app--gacha">
      <header className="ca-header">
        <button type="button" aria-label="返回" className="ca-back" onClick={() => (view === "home" ? onClose() : view === "reveal" ? setView("home") : view === "story" ? setView("home") : setView("home"))}>
          <ChevronLeft size={21} strokeWidth={2.6} />
        </button>
        <img src={GACHA_ICON} alt="扭蛋机" className="ca-header-mascot" draggable={false} />
        <div className="ca-header-title">
          <strong>抽卡</strong>
          <div className="ca-header-sub">角色池 · 服装池 · 都有恋爱剧情</div>
        </div>
        <span className="ca-coin-pill">
          <Coins size={15} /> {coins}
        </span>
      </header>

      {notice ? <div className="ca-notice">{notice}</div> : null}

      {view === "home" ? (
        <div className="ca-scroll">
          <div className="ca-hero">
            <span className="ca-sparkle" style={{ top: 14, right: "36%", fontSize: 15, color: "#e9b949" }}>✦</span>
            <span className="ca-sparkle" style={{ bottom: 16, left: "48%", fontSize: 12, color: "#9b7ed9", animationDelay: "0.9s" }}>✦</span>
            <div className="ca-hero-row">
              <img src={GACHA_ICON} alt="扭蛋机" className="ca-hero-mascot" draggable={false} />
              <div style={{ minWidth: 0 }}>
                <div className="ca-hero-title">摇一摇扭蛋机</div>
                <div className="ca-hero-text">攒够金币就来扭一颗，说不定金色传说正等着你。</div>
              </div>
            </div>
          </div>

          {!dailyClaimed ? (
            <button type="button" onClick={() => { const r = claimDailyBonus(); setDailyClaimed(true); setCoins(r.balance); setNotice(`领取了每日奖励 +200 金币！`); }} className="ca-btn ca-btn--gold ca-btn--block">
              🎁 领取今日奖励 +200 金币
            </button>
          ) : null}

          <div className="ca-pool-grid">
            <button type="button" onClick={() => setPool("role")} className={`ca-pool-card ca-pool-card--role${pool === "role" ? " ca-pool-card--selected" : ""}`}>
              <span className="ca-pool-icon"><RolePoolIcon /></span>
              <div className="ca-pool-name">角色池</div>
              <div className="ca-pool-desc">12 名角色 + 你的 {ownCharacters.length} 名 · 保底 {pity.pityRole}/{GACHA_PITY_ROLE} 抽必出 5 星</div>
              <div className="ca-pity">
                <span className="ca-pity-track"><span className="ca-pity-fill" style={{ width: `${Math.min(100, (pity.pityRole / GACHA_PITY_ROLE) * 100)}%` }} /></span>
              </div>
            </button>
            <button type="button" onClick={() => setPool("outfit")} className={`ca-pool-card ca-pool-card--outfit${pool === "outfit" ? " ca-pool-card--selected" : ""}`}>
              <span className="ca-pool-icon"><OutfitPoolIcon /></span>
              <div className="ca-pool-name">服装池</div>
              <div className="ca-pool-desc">18 件衣服 + 你的 {ownOutfitCards.length} 件 · 保底 {pity.pityOutfit}/{GACHA_PITY_OUTFIT} 抽必出 5 星</div>
              <div className="ca-pity">
                <span className="ca-pity-track"><span className="ca-pity-fill" style={{ width: `${Math.min(100, (pity.pityOutfit / GACHA_PITY_OUTFIT) * 100)}%` }} /></span>
              </div>
            </button>
          </div>

          <div className="ca-card">
            <h3 className="ca-section-title">{pool === "role" ? "角色一览" : "服装一览"}</h3>
            <div className="ca-pool-chips">
              {pool === "role" ? (<>
                {GACHA_CHARACTERS.map(card => (
                  <span key={card.id} className={`ca-pool-chip ca-pool-chip--r${card.rarity}`}>
                    <span className="ca-stars"><Stars rarity={card.rarity} /></span> {card.name}
                  </span>
                ))}
                {getOwnCharacterCards(ownCharacters).map(card => (
                  <span key={card.id} className={`ca-pool-chip ca-pool-chip--r${card.rarity}`}>
                    <span className="ca-stars"><Stars rarity={card.rarity} /></span> {card.name}（你的）
                  </span>
                ))}
              </>) : (<>
                {GACHA_OUTFITS.map(card => (
                  <span key={card.id} className={`ca-pool-chip ca-pool-chip--r${card.rarity}`}>
                    <span className="ca-stars"><Stars rarity={card.rarity} /></span> {card.name}（{getPoolCharacter(card.characterId)?.name}）
                  </span>
                ))}
                {ownOutfitCards.map(card => (
                  <span key={card.id} className={`ca-pool-chip ca-pool-chip--r${card.rarity}`}>
                    <span className="ca-stars"><Stars rarity={card.rarity} /></span> {card.name}
                  </span>
                ))}
              </>)}
            </div>
          </div>

          <div className="ca-draw-row">
            <button type="button" disabled={coins < GACHA_SINGLE_COST} onClick={() => doDraw(1)} className={`ca-btn ca-draw-btn ${coins < GACHA_SINGLE_COST ? "ca-btn--disabled" : "ca-btn--primary"}`}>
              单抽 <span className="ca-draw-cost">🪙100</span>
            </button>
            <button type="button" disabled={coins < GACHA_TEN_COST} onClick={() => doDraw(10)} className={`ca-btn ca-draw-btn ${coins < GACHA_TEN_COST ? "ca-btn--disabled" : "ca-btn--gold"}`}>
              十连 <span className="ca-draw-cost">🪙900</span>
            </button>
          </div>
          {coins < GACHA_SINGLE_COST ? <div style={{ fontSize: 12, color: "#b91c1c", textAlign: "center" }}>金币不足，去约会/直播赚金币。</div> : null}
          <div className="ca-rates-note">
            概率：3 星 70% · 4 星 27% · 5 星 3%<br />十连必出至少 1 张 4 星或以上 · 角色池 60 抽保底 5 星 · 服装池 50 抽保底 5 星（保底只针对 5 星）<br />你的角色卡统一算 4 星，抽到奖励好感 +5、一件专属衣服和专属恋爱剧情；你的衣服分日常装 3 星、约会装/节日装 4 星<br />重复的卡返还金币（角色 3星30 / 4星100 / 5星300；衣服 3星20 / 4星60 / 5星200）
          </div>

          <button type="button" onClick={() => setView("collection")} className="ca-collection-btn">
            📚 我的卡册（{ownedRoleCards.length + drawnOwnCharacters.length} 名角色 · {ownedOutfits.length} 件衣服）
          </button>

          {history.length > 0 ? (
            <div className="ca-card">
              <h3 className="ca-section-title">最近抽到的</h3>
              {history.map(entry => (
                <div key={entry.id} className="ca-history-row">
                  <span className="ca-history-main"><span className="ca-stars" style={{ color: RARITY_META[entry.rarity].color }}><Stars rarity={entry.rarity} /></span> {entry.itemName}</span>
                  <span className="ca-history-side" style={{ color: entry.isNew ? "#16a34a" : "#9a8bb8" }}>{entry.note ?? (entry.isNew ? "新！" : `返还 ${entry.refundCoins} 金币`)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "reveal" ? (
        <div className="ca-scroll">
          <div className={`ca-reveal-title${results.some(r => r.rarity === 5) ? " ca-reveal-title--legend" : ""}`}>
            {results.some(r => r.rarity === 5) ? "✨ 金色传说！抽到了 5 星！✨" : "抽卡完成！"}
          </div>
          <div className={`ca-reveal-grid${results.length === 1 ? " ca-reveal-grid--single" : ""}`}>
            {results.map((result, i) => {
              const meta = RARITY_META[result.rarity];
              return (
                <div key={i} className={`ca-gacha-card ca-gacha-card--r${result.rarity}`} style={{ animationDelay: `${i * 90}ms` }}>
                  {result.isNew ? <span className="ca-new-badge">NEW</span> : null}
                  {result.rarity === 5 ? (<>
                    <span className="ca-star-burst" style={{ left: "14%", top: 8, ["--bx" as string]: "-18px", ["--by" as string]: "-26px" }}>✦</span>
                    <span className="ca-star-burst" style={{ right: "16%", top: 6, ["--bx" as string]: "16px", ["--by" as string]: "-30px", animationDelay: "0.1s" }}>⭐</span>
                    <span className="ca-star-burst" style={{ left: "46%", top: 2, ["--bx" as string]: "2px", ["--by" as string]: "-36px", animationDelay: "0.18s" }}>✦</span>
                  </>) : null}
                  <div className={`ca-gacha-rarity ca-gacha-rarity--r${result.rarity}`}><Stars rarity={result.rarity} /> {meta.label}</div>
                  {result.poolId === "role" && result.avatar ? (
                    <img src={result.avatar} alt={result.itemName} className="ca-gacha-avatar" />
                  ) : (
                    <div className="ca-gacha-emoji">{result.poolId === "role" ? "👤" : "👗"}</div>
                  )}
                  <div className="ca-gacha-name">{result.itemName}</div>
                  <div className="ca-gacha-sub">
                    {result.poolId === "outfit" ? `${result.characterName} · ${result.color}` : "角色卡"}
                  </div>
                  {result.isOwn && result.poolId === "role" ? (
                    <div className="ca-gacha-note ca-gacha-note--own">抽到了你自己的 {result.characterName}！已解锁专属恋爱剧情</div>
                  ) : null}
                  {result.note ? (
                    <div className="ca-gacha-note ca-gacha-note--new">{result.note}</div>
                  ) : (
                    <div className={`ca-gacha-note ${result.isNew ? "ca-gacha-note--new" : "ca-gacha-note--dup"}`}>
                      {result.isNew ? "新卡！" : `已拥有，返还 ${result.refundCoins} 金币`}
                    </div>
                  )}
                  <button type="button" onClick={() => openStory(result.itemId, result.itemName)} className="ca-story-btn" style={{ borderColor: meta.color, color: meta.color }}>
                    <BookOpen size={13} /> 看恋爱剧情
                  </button>
                </div>
              );
            })}
          </div>
          <button type="button" onClick={() => setView("home")} className="ca-btn ca-btn--primary ca-btn--block">继续抽卡</button>
        </div>
      ) : null}

      {view === "story" && story ? (
        <div className="ca-scroll">
          <div className="ca-card ca-story-head">
            <div className="ca-story-title">{story.cardName}的恋爱剧情</div>
            <div className="ca-segmented ca-segmented--violet" style={{ marginTop: 12 }}>
              <button type="button" onClick={() => { setStoryMode("text"); setChoiceStep(0); setChoiceOutcomes([]); }} className={storyMode === "text" ? "ca-seg-active" : ""}>纯文字版</button>
              <button type="button" onClick={() => { setStoryMode("choice"); setChoiceStep(0); setChoiceOutcomes([]); }} className={storyMode === "choice" ? "ca-seg-active" : ""}>选项版</button>
            </div>
          </div>
          {storyMode === "text" ? (
            <div className="ca-card ca-story-body">{story.story.text}</div>
          ) : choiceStep < 3 ? (
            <div className="ca-card" style={{ padding: 18 }}>
              <div className="ca-story-progress">选择 {choiceStep + 1} / 3</div>
              <p className="ca-story-prompt">{story.story.choices[choiceStep].prompt}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {story.story.choices[choiceStep].options.map((option, optionIndex) => (
                  <button key={option.label} type="button" onClick={() => chooseStoryOption(option.outcome)} className="ca-option-btn ca-option-btn--violet">
                    <span className="ca-option-letter">{String.fromCharCode(65 + optionIndex)}</span>
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
              {choiceOutcomes.length > 0 ? (
                <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                  {choiceOutcomes.map((outcome, i) => (
                    <div key={i} className="ca-outcome">{outcome}</div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="ca-card ca-ending-box">
              <div className="ca-ending-box-title">结局</div>
              {choiceOutcomes.map((outcome, i) => (
                <p key={i} className="ca-outcome" style={{ margin: "6px 0" }}>{outcome}</p>
              ))}
              <p className="ca-story-body" style={{ padding: 0, marginTop: 10 }}>{story.story.ending}</p>
            </div>
          )}
          <button type="button" onClick={finishStory} className="ca-btn ca-btn--primary ca-btn--block">
            {hasReadStory(story.story.cardId) ? "看完了" : "看完了（首次看完该卡好感 +1）"}
          </button>
        </div>
      ) : null}

      {view === "collection" ? (
        <div className="ca-scroll">
          <div className="ca-segmented ca-segmented--violet">
            <button type="button" onClick={() => setCollectionTab("role")} className={collectionTab === "role" ? "ca-seg-active" : ""}>角色（{ownedRoleCards.length + drawnOwnCharacters.length}）</button>
            <button type="button" onClick={() => setCollectionTab("outfit")} className={collectionTab === "outfit" ? "ca-seg-active" : ""}>衣服（{ownedOutfits.length}）</button>
          </div>
          {collectionTab === "role" ? (
            ownedRoleCards.length + drawnOwnCharacters.length === 0 ? (
              <div className="ca-empty">还没有抽到角色，去角色池抽一张吧。</div>
            ) : (
              <div className="ca-collection-grid">
                {ownedRoleCards.map(char => {
                  const poolId = (char.tags ?? []).find(t => t.startsWith("gacha:"))?.slice("gacha:".length) ?? "";
                  const card = getPoolCharacter(poolId);
                  const read = hasReadStory(poolId);
                  return (
                    <div key={char.id} className={`ca-collection-card${card ? ` ca-gacha-card--r${card.rarity}` : ""}`}>
                      <span className="ca-avatar-fallback" style={{ width: 52, height: 52, fontSize: 21, margin: "0 auto", background: "linear-gradient(145deg,#c0a8ec,#9b7ed9)" }}>{char.name.slice(0, 1)}</span>
                      <div className="ca-collection-name">{char.name}</div>
                      <div className="ca-stars" style={{ color: card ? RARITY_META[card.rarity].color : "#9a8bb8", fontSize: 12 }}>{card ? <Stars rarity={card.rarity} /> : ""}</div>
                      <div className="ca-collection-sub">{card?.persona}</div>
                      <button type="button" onClick={() => openStory(poolId, char.name)} className="ca-story-btn">
                        {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                      </button>
                    </div>
                  );
                })}
                {drawnOwnCharacters.map(char => {
                  const read = hasReadStory(`own:${char.id}`);
                  return (
                    <div key={char.id} className="ca-collection-card ca-gacha-card--r4">
                      {char.avatar ? (
                        <img src={char.avatar} alt={char.name} className="ca-avatar" style={{ width: 52, height: 52, margin: "0 auto", display: "block" }} />
                      ) : (
                        <span className="ca-avatar-fallback" style={{ width: 52, height: 52, fontSize: 21, margin: "0 auto", background: "linear-gradient(145deg,#c0a8ec,#9b7ed9)" }}>{char.name.slice(0, 1)}</span>
                      )}
                      <div className="ca-collection-name">{char.name}</div>
                      <div className="ca-stars" style={{ color: "#9333ea", fontSize: 12 }}><Stars rarity={4} /> 你的角色</div>
                      <div className="ca-collection-sub">{char.persona}</div>
                      <button type="button" onClick={() => openStory(`own:${char.id}`, char.name)} className="ca-story-btn">
                        {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            ownedOutfits.length === 0 ? (
              <div className="ca-empty">还没有抽到衣服，去服装池抽一件吧。</div>
            ) : (
              <div className="ca-collection-grid">
                {ownedOutfits.map(({ instanceId, characterName }) => {
                  const resolved = resolveOutfitInstance(instanceId);
                  if (!resolved) return null;
                  const read = hasReadStory(getStoryIdForCard(resolved.outfitId));
                  return (
                    <div key={instanceId} className={`ca-collection-card ca-gacha-card--r${resolved.rarity}`}>
                      <span className="ca-gacha-emoji" style={{ background: RARITY_META[resolved.rarity].bg }}>👗</span>
                      <div className="ca-collection-name">{resolved.name} · {resolved.color}</div>
                      <div className="ca-collection-sub">{characterName} 专属 · <span className="ca-stars" style={{ color: RARITY_META[resolved.rarity].color }}><Stars rarity={resolved.rarity} /></span></div>
                      <button type="button" onClick={() => openStory(resolved.outfitId, `${characterName}·${resolved.name}`)} className="ca-story-btn">
                        {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      ) : null}
    </div>
  );
}

export default GachaApp;
