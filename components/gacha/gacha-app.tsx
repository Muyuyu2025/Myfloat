// components/gacha/gacha-app.tsx
// 抽卡 App：星级按恋与深空（3 星／4 星／5 星），卡分角色卡和衣服卡，
// 每张卡都有恋爱剧情（恋与制作人式），纯文字版和选项版两种模式都保留、用户自选。
import { useEffect, useState } from "react";
import { ChevronLeft, Coins, Gift, Sparkles, Star, BookOpen, Check } from "lucide-react";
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
import { GachaGiftIcon } from "@/components/cute-icons";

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

function stars(rarity: GachaRarity): string {
  return "★".repeat(rarity) + "☆".repeat(5 - rarity);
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
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(180deg,#fff8e6 0%,#f3e8ff 60%,#e6e0ff 100%)", color: "#3a2b30" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid #e6d9ff", background: "rgba(255,255,255,.8)" }}>
        <button type="button" aria-label="返回" onClick={() => (view === "home" ? onClose() : view === "reveal" ? setView("home") : view === "story" ? setView("home") : setView("home"))} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#7c3aed", display: "flex" }}>
          <ChevronLeft size={22} strokeWidth={2.5} />
        </button>
        <GachaGiftIcon style={{ width: 30, height: 30 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 16 }}>抽卡</strong>
          <div style={{ fontSize: 11, color: "#8b7bb8" }}>角色池 · 服装池 · 每张卡都有恋爱剧情</div>
        </div>
        <span style={{ display: "flex", alignItems: "center", gap: 4, background: "#fff", border: "1px solid #e6d9ff", borderRadius: 999, padding: "4px 10px", fontSize: 13, fontWeight: 700, color: "#b8860b" }}>
          <Coins size={15} /> {coins}
        </span>
      </header>

      {notice ? (
        <div style={{ margin: "8px 12px 0", background: "#fff", border: "1px solid #e6d9ff", color: "#6d28d9", borderRadius: 10, padding: "8px 10px", fontSize: 13 }}>{notice}</div>
      ) : null}

      {view === "home" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {!dailyClaimed ? (
            <button type="button" onClick={() => { const r = claimDailyBonus(); setDailyClaimed(true); setCoins(r.balance); setNotice(`领取了每日奖励 +200 金币！`); }} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#fbbf24,#f59e0b)", color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
              🎁 领取今日奖励 +200 金币
            </button>
          ) : null}

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setPool("role")} style={{ flex: 1, border: pool === "role" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: pool === "role" ? "#ede9fe" : "#fff", borderRadius: 12, padding: "12px 8px", cursor: "pointer" }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>角色池</div>
              <div style={{ fontSize: 11, color: "#8b7bb8", marginTop: 2 }}>12 名角色 + 你的 {ownCharacters.length} 名 · 保底 {pity.pityRole}/{GACHA_PITY_ROLE} 抽必出 5 星</div>
            </button>
            <button type="button" onClick={() => setPool("outfit")} style={{ flex: 1, border: pool === "outfit" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: pool === "outfit" ? "#ede9fe" : "#fff", borderRadius: 12, padding: "12px 8px", cursor: "pointer" }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>服装池</div>
              <div style={{ fontSize: 11, color: "#8b7bb8", marginTop: 2 }}>18 件衣服 + 你的 {ownOutfitCards.length} 件 · 保底 {pity.pityOutfit}/{GACHA_PITY_OUTFIT} 抽必出 5 星</div>
            </button>
          </div>

          <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{pool === "role" ? "角色一览" : "服装一览"}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {pool === "role" ? (<>
                {GACHA_CHARACTERS.map(card => (
                  <span key={card.id} style={{ border: `1px solid ${RARITY_META[card.rarity].color}55`, background: RARITY_META[card.rarity].bg, borderRadius: 999, padding: "4px 10px", fontSize: 12 }}>
                    {stars(card.rarity)} {card.name}
                  </span>
                ))}
                {getOwnCharacterCards(ownCharacters).map(card => (
                  <span key={card.id} style={{ border: `1px solid ${RARITY_META[card.rarity].color}55`, background: RARITY_META[card.rarity].bg, borderRadius: 999, padding: "4px 10px", fontSize: 12 }}>
                    {stars(card.rarity)} {card.name}（你的）
                  </span>
                ))}
              </>) : (<>
                {GACHA_OUTFITS.map(card => (
                  <span key={card.id} style={{ border: `1px solid ${RARITY_META[card.rarity].color}55`, background: RARITY_META[card.rarity].bg, borderRadius: 999, padding: "4px 10px", fontSize: 12 }}>
                    {stars(card.rarity)} {card.name}（{getPoolCharacter(card.characterId)?.name}）
                  </span>
                ))}
                {ownOutfitCards.map(card => (
                  <span key={card.id} style={{ border: `1px solid ${RARITY_META[card.rarity].color}55`, background: RARITY_META[card.rarity].bg, borderRadius: 999, padding: "4px 10px", fontSize: 12 }}>
                    {stars(card.rarity)} {card.name}
                  </span>
                ))}
              </>)}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={coins < GACHA_SINGLE_COST} onClick={() => doDraw(1)} style={{ flex: 1, border: "none", borderRadius: 12, padding: "14px", background: coins < GACHA_SINGLE_COST ? "#e6e0f0" : "linear-gradient(135deg,#a78bfa,#7c3aed)", color: coins < GACHA_SINGLE_COST ? "#8b7bb8" : "#fff", fontWeight: 800, fontSize: 15, cursor: coins < GACHA_SINGLE_COST ? "not-allowed" : "pointer" }}>
              单抽 🪙100
            </button>
            <button type="button" disabled={coins < GACHA_TEN_COST} onClick={() => doDraw(10)} style={{ flex: 1, border: "none", borderRadius: 12, padding: "14px", background: coins < GACHA_TEN_COST ? "#e6e0f0" : "linear-gradient(135deg,#fbbf24,#d97706)", color: coins < GACHA_TEN_COST ? "#8b7bb8" : "#fff", fontWeight: 800, fontSize: 15, cursor: coins < GACHA_TEN_COST ? "not-allowed" : "pointer" }}>
              十连 🪙900
            </button>
          </div>
          {coins < GACHA_SINGLE_COST ? <div style={{ fontSize: 12, color: "#b91c1c", textAlign: "center" }}>金币不足，去约会/直播赚金币。</div> : null}
          <div style={{ fontSize: 11, color: "#8b7bb8", textAlign: "center", lineHeight: 1.6 }}>
            概率：3 星 70% · 4 星 27% · 5 星 3%<br />十连必出至少 1 张 4 星或以上 · 角色池 60 抽保底 5 星 · 服装池 50 抽保底 5 星（保底只针对 5 星）<br />你的角色卡统一算 4 星，抽到奖励好感 +5、一件专属衣服和专属恋爱剧情；你的衣服分日常装 3 星、约会装/节日装 4 星<br />重复的卡返还金币（角色 3星30 / 4星100 / 5星300；衣服 3星20 / 4星60 / 5星200）
          </div>

          <button type="button" onClick={() => setView("collection")} style={{ border: "1px solid #e6d9ff", background: "#fff", borderRadius: 12, padding: "12px", fontWeight: 700, fontSize: 14, cursor: "pointer", color: "#6d28d9" }}>
            📚 我的卡册（{ownedRoleCards.length + drawnOwnCharacters.length} 名角色 · {ownedOutfits.length} 件衣服）
          </button>

          {history.length > 0 ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>最近抽到的</div>
              {history.map(entry => (
                <div key={entry.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "5px 0", fontSize: 12, borderTop: "1px solid #f3e8ff" }}>
                  <span>{stars(entry.rarity)} {entry.itemName}</span>
                  <span style={{ color: entry.isNew ? "#16a34a" : "#8b7bb8", flexShrink: 0, textAlign: "right" }}>{entry.note ?? (entry.isNew ? "新！" : `返还 ${entry.refundCoins} 金币`)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "reveal" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ textAlign: "center", fontWeight: 800, fontSize: 16, color: "#6d28d9" }}>
            {results.some(r => r.rarity === 5) ? "✨ 金色传说！抽到了 5 星！✨" : "抽卡完成！"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: results.length === 1 ? "1fr" : "1fr 1fr", gap: 10 }}>
            {results.map((result, i) => {
              const meta = RARITY_META[result.rarity];
              return (
                <div key={i} style={{ background: result.rarity === 5 ? "linear-gradient(135deg,#fef3c7,#fde68a)" : "#fff", border: `2px solid ${meta.color}`, borderRadius: 16, padding: 14, textAlign: "center", boxShadow: result.rarity === 5 ? "0 0 24px rgba(217,119,6,.45)" : "none" }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: meta.color }}>{stars(result.rarity)} {meta.label}</div>
                  {result.poolId === "role" && result.avatar ? (
                    <img src={result.avatar} alt={result.itemName} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", margin: "6px auto", display: "block" }} />
                  ) : (
                    <div style={{ fontSize: 28, margin: "6px 0" }}>{result.poolId === "role" ? "👤" : "👗"}</div>
                  )}
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{result.itemName}</div>
                  <div style={{ fontSize: 12, color: "#8b7bb8", marginTop: 2 }}>
                    {result.poolId === "outfit" ? `${result.characterName} · ${result.color}` : "角色卡"}
                  </div>
                  {result.isOwn && result.poolId === "role" ? (
                    <div style={{ fontSize: 12, marginTop: 6, fontWeight: 700, color: "#6d28d9" }}>抽到了你自己的 {result.characterName}！已解锁专属恋爱剧情</div>
                  ) : null}
                  {result.note ? (
                    <div style={{ fontSize: 12, marginTop: 6, fontWeight: 700, color: "#16a34a" }}>{result.note}</div>
                  ) : (
                    <div style={{ fontSize: 12, marginTop: 6, fontWeight: 700, color: result.isNew ? "#16a34a" : "#8b7bb8" }}>
                      {result.isNew ? "新卡！" : `已拥有，返还 ${result.refundCoins} 金币`}
                    </div>
                  )}
                  <button type="button" onClick={() => openStory(result.itemId, result.itemName)} style={{ marginTop: 8, border: `1px solid ${meta.color}`, background: "#fff", borderRadius: 999, padding: "5px 12px", fontSize: 12, cursor: "pointer", color: meta.color, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <BookOpen size={13} /> 看恋爱剧情
                  </button>
                </div>
              );
            })}
          </div>
          <button type="button" onClick={() => setView("home")} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#a78bfa,#7c3aed)", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>继续抽卡</button>
        </div>
      ) : null}

      {view === "story" && story ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ background: "#fff", borderRadius: 14, padding: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{story.cardName}的恋爱剧情</div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button type="button" onClick={() => { setStoryMode("text"); setChoiceStep(0); setChoiceOutcomes([]); }} style={{ flex: 1, border: storyMode === "text" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: storyMode === "text" ? "#ede9fe" : "#fff", borderRadius: 10, padding: "8px", fontWeight: 700, cursor: "pointer" }}>纯文字版</button>
              <button type="button" onClick={() => { setStoryMode("choice"); setChoiceStep(0); setChoiceOutcomes([]); }} style={{ flex: 1, border: storyMode === "choice" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: storyMode === "choice" ? "#ede9fe" : "#fff", borderRadius: 10, padding: "8px", fontWeight: 700, cursor: "pointer" }}>选项版</button>
            </div>
          </div>
          {storyMode === "text" ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 16, fontSize: 14, lineHeight: 1.9, whiteSpace: "pre-wrap" }}>{story.story.text}</div>
          ) : choiceStep < 3 ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 12, color: "#8b7bb8" }}>选择 {choiceStep + 1} / 3</div>
              <p style={{ fontSize: 15, fontWeight: 700, margin: "8px 0 12px", lineHeight: 1.6 }}>{story.story.choices[choiceStep].prompt}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {story.story.choices[choiceStep].options.map(option => (
                  <button key={option.label} type="button" onClick={() => chooseStoryOption(option.outcome)} style={{ textAlign: "left", border: "1px solid #e6d9ff", background: "#faf5ff", borderRadius: 10, padding: "10px 12px", fontSize: 13, cursor: "pointer", lineHeight: 1.5 }}>{option.label}</button>
                ))}
              </div>
              {choiceOutcomes.length > 0 ? (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  {choiceOutcomes.map((outcome, i) => (
                    <div key={i} style={{ background: "#f3e8ff", borderRadius: 10, padding: "10px 12px", fontSize: 13, lineHeight: 1.6 }}>{outcome}</div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div style={{ background: "#fff", borderRadius: 14, padding: 16 }}>
              <div style={{ fontWeight: 800, marginBottom: 8 }}>结局</div>
              {choiceOutcomes.map((outcome, i) => (
                <p key={i} style={{ fontSize: 13, lineHeight: 1.7, margin: "6px 0", color: "#6b5b7a" }}>{outcome}</p>
              ))}
              <p style={{ fontSize: 14, lineHeight: 1.8, marginTop: 10 }}>{story.story.ending}</p>
            </div>
          )}
          <button type="button" onClick={finishStory} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#a78bfa,#7c3aed)", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
            {hasReadStory(story.story.cardId) ? "看完了" : "看完了（首次看完该卡好感 +1）"}
          </button>
        </div>
      ) : null}

      {view === "collection" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setCollectionTab("role")} style={{ flex: 1, border: collectionTab === "role" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: collectionTab === "role" ? "#ede9fe" : "#fff", borderRadius: 10, padding: "10px", fontWeight: 700, cursor: "pointer" }}>角色（{ownedRoleCards.length + drawnOwnCharacters.length}）</button>
            <button type="button" onClick={() => setCollectionTab("outfit")} style={{ flex: 1, border: collectionTab === "outfit" ? "2px solid #7c3aed" : "2px solid #e6d9ff", background: collectionTab === "outfit" ? "#ede9fe" : "#fff", borderRadius: 10, padding: "10px", fontWeight: 700, cursor: "pointer" }}>衣服（{ownedOutfits.length}）</button>
          </div>
          {collectionTab === "role" ? (
            ownedRoleCards.length + drawnOwnCharacters.length === 0 ? (
              <div style={{ background: "#fff", borderRadius: 12, padding: 16, fontSize: 14, textAlign: "center", color: "#8b7bb8" }}>还没有抽到角色，去角色池抽一张吧。</div>
            ) : (<>
              {ownedRoleCards.map(char => {
              const poolId = (char.tags ?? []).find(t => t.startsWith("gacha:"))?.slice("gacha:".length) ?? "";
              const card = getPoolCharacter(poolId);
              const read = hasReadStory(poolId);
              return (
                <div key={char.id} style={{ background: "#fff", borderRadius: 12, padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ width: 44, height: 44, borderRadius: "50%", background: "linear-gradient(135deg,#c4b5fd,#7c3aed)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700 }}>{char.name.slice(0, 1)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{char.name} <span style={{ color: card ? RARITY_META[card.rarity].color : "#8b7bb8", fontSize: 12 }}>{card ? stars(card.rarity) : ""}</span></div>
                    <div style={{ fontSize: 12, color: "#8b7bb8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{card?.persona}</div>
                  </div>
                  <button type="button" onClick={() => openStory(poolId, char.name)} style={{ border: "1px solid #e6d9ff", background: "#faf5ff", borderRadius: 999, padding: "6px 12px", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                    {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                  </button>
                </div>
              );
              })}
              {drawnOwnCharacters.map(char => {
                const read = hasReadStory(`own:${char.id}`);
                return (
                  <div key={char.id} style={{ background: "#fff", borderRadius: 12, padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
                    {char.avatar ? (
                      <img src={char.avatar} alt={char.name} style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                    ) : (
                      <span style={{ width: 44, height: 44, borderRadius: "50%", background: "linear-gradient(135deg,#c4b5fd,#7c3aed)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700, flexShrink: 0 }}>{char.name.slice(0, 1)}</span>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{char.name} <span style={{ color: "#9333ea", fontSize: 12 }}>★★★★☆ 你的角色</span></div>
                      <div style={{ fontSize: 12, color: "#8b7bb8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{char.persona}</div>
                    </div>
                    <button type="button" onClick={() => openStory(`own:${char.id}`, char.name)} style={{ border: "1px solid #e6d9ff", background: "#faf5ff", borderRadius: 999, padding: "6px 12px", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                      {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                    </button>
                  </div>
                );
              })}
            </>)
          ) : (
            ownedOutfits.length === 0 ? (
              <div style={{ background: "#fff", borderRadius: 12, padding: 16, fontSize: 14, textAlign: "center", color: "#8b7bb8" }}>还没有抽到衣服，去服装池抽一件吧。</div>
            ) : ownedOutfits.map(({ instanceId, characterName }) => {
              const resolved = resolveOutfitInstance(instanceId);
              if (!resolved) return null;
              const read = hasReadStory(getStoryIdForCard(resolved.outfitId));
              return (
                <div key={instanceId} style={{ background: "#fff", borderRadius: 12, padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ width: 44, height: 44, borderRadius: 12, background: RARITY_META[resolved.rarity].bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>👗</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{resolved.name} · {resolved.color}</div>
                    <div style={{ fontSize: 12, color: "#8b7bb8" }}>{characterName} 专属 · <span style={{ color: RARITY_META[resolved.rarity].color }}>{stars(resolved.rarity)}</span></div>
                  </div>
                  <button type="button" onClick={() => openStory(resolved.outfitId, `${characterName}·${resolved.name}`)} style={{ border: "1px solid #e6d9ff", background: "#faf5ff", borderRadius: 999, padding: "6px 12px", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                    {read ? <Check size={13} color="#16a34a" /> : <BookOpen size={13} />} 剧情
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}

export default GachaApp;
