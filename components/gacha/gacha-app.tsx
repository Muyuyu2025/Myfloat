// components/gacha/gacha-app.tsx
// 抽卡 App：星级按恋与深空（3 星／4 星／5 星），卡分角色卡和衣服卡，
// 每张卡都有恋爱剧情（恋与制作人式），纯文字版和选项版两种模式都保留、用户自选。
// 视觉：与小手机其他自带 App 一致的默认长相（PageShell + menu-group/g-card/ui-btn 等默认组件）。
import { useEffect, useState } from "react";
import { Coins, BookOpen, Check, ChevronRight, Gift, Layers, Shirt, Star } from "lucide-react";
import { PageShell } from "@/components/ui/page-shell";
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
type View = "home" | "pool" | "reveal" | "story" | "collection";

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
      {rarity < 5 ? <span style={{ opacity: 0.28 }}>{"☆".repeat(5 - rarity)}</span> : null}
    </>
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

  const coinBadge = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--c-text-title)", fontVariantNumeric: "tabular-nums" }}>
      <Coins size={15} strokeWidth={1.5} /> {coins}
    </span>
  );

  return (
    <PageShell
      title="抽卡"
      onBack={() => (view === "home" ? onClose() : setView("home"))}
      rightAction={coinBadge}
    >
      <div className="page-menu" style={{ gap: 16, paddingBottom: 24 }}>
        {notice ? <div className="g-card" style={{ padding: "10px 14px", fontSize: 12.5, color: "var(--c-text-title)" }}>{notice}</div> : null}

        {view === "home" ? (
          <>
            <div className="g-card">
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="ui-chip" data-selected={pool === "role" ? "" : undefined} style={pool === "role" ? { background: "#eee7f7", color: "#7d68a3" } : undefined} onClick={() => setPool("role")}>角色池</button>
                <button type="button" className="ui-chip" data-selected={pool === "outfit" ? "" : undefined} style={pool === "outfit" ? { background: "#eee7f7", color: "#7d68a3" } : undefined} onClick={() => setPool("outfit")}>服装池</button>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6 }}>
                {pool === "role"
                  ? `12 名角色 + 你的 ${ownCharacters.length} 名角色卡（统一 4 星）`
                  : `18 件衣服 + 你的 ${ownOutfitCards.length} 件专属衣服`}
                <br />
                {coins} 金币 · {pool === "role" ? `角色池保底 ${pity.pityRole}/${GACHA_PITY_ROLE}` : `服装池保底 ${pity.pityOutfit}/${GACHA_PITY_OUTFIT}`}
              </div>
              <div aria-hidden="true" style={{ height: 2, borderRadius: 999, background: "rgba(201, 164, 92, 0.16)", overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, ((pool === "role" ? pity.pityRole : pity.pityOutfit) / (pool === "role" ? GACHA_PITY_ROLE : GACHA_PITY_OUTFIT)) * 100)}%`, height: "100%", borderRadius: 999, background: "linear-gradient(90deg, #e8c987, #c9a45c)" }} />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button type="button" className="ui-btn ui-btn-outline" style={{ flex: 1 }} disabled={coins < GACHA_SINGLE_COST} onClick={() => doDraw(1)}>
                  单抽 · {GACHA_SINGLE_COST} 金币
                </button>
                <button type="button" className="ui-btn ui-btn-primary" style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }} disabled={coins < GACHA_TEN_COST} onClick={() => doDraw(10)}>
                  <Star size={13} strokeWidth={1.6} color="#e8c987" fill="rgba(232, 201, 135, 0.45)" /> 十连 · {GACHA_TEN_COST} 金币
                </button>
              </div>
              {coins < GACHA_SINGLE_COST ? <div style={{ fontSize: 12, color: "var(--c-danger)" }}>金币不足，去约会或直播赚金币。</div> : null}
            </div>

            <div className="menu-group">
              {!dailyClaimed ? (
                <button type="button" className="menu-item" onClick={() => { const r = claimDailyBonus(); setDailyClaimed(true); setCoins(r.balance); setNotice("领取了每日奖励 +200 金币！"); }}>
                  <span className="menu-icon" style={{ color: "var(--c-warning)" }}><Gift size={20} strokeWidth={1.5} /></span>
                  <span className="menu-label-group">
                    <span className="menu-label">领取今日奖励</span>
                    <span className="menu-desc">+200 金币，每天一次</span>
                  </span>
                  <span className="menu-right"><ChevronRight size={16} /></span>
                </button>
              ) : null}
              <button type="button" className="menu-item" onClick={() => setView("pool")}>
                <span className="menu-icon" style={{ color: "var(--c-icon-active)" }}><Layers size={20} strokeWidth={1.5} /></span>
                <span className="menu-label-group">
                  <span className="menu-label">看看池子</span>
                  <span className="menu-desc">角色 / 服装一览、概率与保底</span>
                </span>
                <span className="menu-right"><ChevronRight size={16} /></span>
              </button>
              <button type="button" className="menu-item" onClick={() => setView("collection")}>
                <span className="menu-icon" style={{ color: "var(--c-icon-active)" }}><BookOpen size={20} strokeWidth={1.5} /></span>
                <span className="menu-label-group">
                  <span className="menu-label">我的收藏</span>
                  <span className="menu-desc">抽到的角色、衣服和恋爱剧情</span>
                </span>
                <span className="menu-right"><ChevronRight size={16} /></span>
              </button>
            </div>
          </>
        ) : null}

        {view === "pool" ? (
          <>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="ui-chip" data-selected={pool === "role" ? "" : undefined} onClick={() => setPool("role")}>角色池</button>
              <button type="button" className="ui-chip" data-selected={pool === "outfit" ? "" : undefined} onClick={() => setPool("outfit")}>服装池</button>
            </div>
            <div>
              <p className="card-section-label" style={{ margin: "0 4px 8px" }}>
                {pool === "role" ? `角色一览（12 名 + 你的 ${ownCharacters.length} 名）` : `服装一览（18 件 + 你的 ${ownOutfitCards.length} 件）`}
              </p>
              <div className="menu-group">
                {pool === "role" ? (<>
                  {GACHA_CHARACTERS.map(card => (
                    <div key={card.id} className="menu-item" style={{ cursor: "default" }}>
                      <span className="menu-label-group"><span className="menu-label">{card.name}</span></span>
                      <span className="menu-right" style={{ color: RARITY_META[card.rarity].color, fontSize: 12 }}><Stars rarity={card.rarity} /></span>
                    </div>
                  ))}
                  {getOwnCharacterCards(ownCharacters).map(card => (
                    <div key={card.id} className="menu-item" style={{ cursor: "default" }}>
                      <span className="menu-label-group">
                        <span className="menu-label">{card.name}</span>
                        <span className="menu-desc">你的角色卡</span>
                      </span>
                      <span className="menu-right" style={{ color: RARITY_META[card.rarity].color, fontSize: 12 }}><Stars rarity={card.rarity} /></span>
                    </div>
                  ))}
                </>) : (<>
                  {GACHA_OUTFITS.map(card => (
                    <div key={card.id} className="menu-item" style={{ cursor: "default" }}>
                      <span className="menu-label-group">
                        <span className="menu-label">{card.name}</span>
                        <span className="menu-desc">{getPoolCharacter(card.characterId)?.name}专属</span>
                      </span>
                      <span className="menu-right" style={{ color: RARITY_META[card.rarity].color, fontSize: 12 }}><Stars rarity={card.rarity} /></span>
                    </div>
                  ))}
                  {ownOutfitCards.map(card => (
                    <div key={card.id} className="menu-item" style={{ cursor: "default" }}>
                      <span className="menu-label-group"><span className="menu-label">{card.name}</span></span>
                      <span className="menu-right" style={{ color: RARITY_META[card.rarity].color, fontSize: 12 }}><Stars rarity={card.rarity} /></span>
                    </div>
                  ))}
                </>)}
              </div>
            </div>
            <div className="g-card" style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.7 }}>
              概率：3 星 70% · 4 星 27% · 5 星 3%。十连必出至少 1 张 4 星或以上；角色池 60 抽、服装池 50 抽保底 5 星，保底只针对 5 星。
              你的角色卡统一算 4 星，抽到奖励好感 +5、一件专属衣服和专属恋爱剧情；你的衣服分日常装 3 星、约会装/节日装 4 星。
              重复的卡返还金币（角色 3星30 / 4星100 / 5星300；衣服 3星20 / 4星60 / 5星200）。
            </div>
            {history.length > 0 ? (
              <div>
                <p className="card-section-label" style={{ margin: "0 4px 8px" }}>最近抽到的</p>
                <div className="menu-group">
                  {history.map(entry => (
                    <div key={entry.id} className="menu-item" style={{ cursor: "default" }}>
                      <span className="menu-label-group">
                        <span className="menu-label">
                          <span style={{ color: RARITY_META[entry.rarity].color, fontSize: 12, marginRight: 6 }}><Stars rarity={entry.rarity} /></span>
                          {entry.itemName}
                        </span>
                      </span>
                      <span className="menu-right" style={{ fontSize: 12 }}>{entry.note ?? (entry.isNew ? "新" : `返还 ${entry.refundCoins} 金币`)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {view === "reveal" ? (
          <>
            <p className="card-section-label" style={{ margin: "0 4px" }}>
              {results.some(r => r.rarity === 5) ? "金色传说 · 5 星" : "抽卡完成"}
            </p>
            <div className="menu-group">
              {results.map((result, i) => {
                const meta = RARITY_META[result.rarity];
                return (
                  <div key={i} className="menu-item" style={{ cursor: "default", alignItems: "flex-start" }}>
                    {result.poolId === "role" && result.avatar ? (
                      <img src={result.avatar} alt={result.itemName} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                    ) : (
                      <span className="ui-avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0 }}>{result.itemName.slice(0, 1)}</span>
                    )}
                    <span className="menu-label-group">
                      <span className="menu-label">
                        {result.itemName}
                        {result.isNew ? <span className="ui-badge" data-variant="action" style={{ marginLeft: 8 }}>NEW</span> : null}
                      </span>
                      <span className="menu-desc">
                        <span style={{ color: meta.color }}><Stars rarity={result.rarity} /> {meta.label}</span>
                        {" · "}{result.poolId === "outfit" ? `${result.characterName} · ${result.color}` : "角色卡"}
                      </span>
                      {result.isOwn && result.poolId === "role" ? (
                        <span className="menu-desc">抽到了你自己的 {result.characterName}！已解锁专属恋爱剧情</span>
                      ) : null}
                      <span className="menu-desc">
                        {result.note ?? (result.isNew ? "新卡！" : `已拥有，返还 ${result.refundCoins} 金币`)}
                      </span>
                    </span>
                    <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "6px 8px", fontSize: 12 }} onClick={() => openStory(result.itemId, result.itemName)}>
                      <BookOpen size={13} /> 剧情
                    </button>
                  </div>
                );
              })}
            </div>
            <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={() => setView("home")}>继续抽卡</button>
          </>
        ) : null}

        {view === "story" && story ? (
          <>
            <div className="g-card">
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--c-text-title)" }}>{story.cardName}的恋爱剧情</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="ui-chip" data-selected={storyMode === "text" ? "" : undefined} onClick={() => { setStoryMode("text"); setChoiceStep(0); setChoiceOutcomes([]); }}>纯文字版</button>
                <button type="button" className="ui-chip" data-selected={storyMode === "choice" ? "" : undefined} onClick={() => { setStoryMode("choice"); setChoiceStep(0); setChoiceOutcomes([]); }}>选项版</button>
              </div>
            </div>
            {storyMode === "text" ? (
              <div className="g-card" style={{ fontSize: 14, lineHeight: 1.8, color: "var(--c-text-title)", whiteSpace: "pre-wrap" }}>{story.story.text}</div>
            ) : choiceStep < 3 ? (
              <div className="g-card">
                <div style={{ fontSize: 12, color: "var(--c-text)" }}>选择 {choiceStep + 1} / 3</div>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: "var(--c-text-title)" }}>{story.story.choices[choiceStep].prompt}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {story.story.choices[choiceStep].options.map((option, optionIndex) => (
                    <button key={option.label} type="button" className="ui-btn ui-btn-outline" style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => chooseStoryOption(option.outcome)}>
                      {String.fromCharCode(65 + optionIndex)}. {option.label}
                    </button>
                  ))}
                </div>
                {choiceOutcomes.map((outcome, i) => (
                  <div key={i} style={{ fontSize: 13, lineHeight: 1.7, color: "var(--c-text)" }}>{outcome}</div>
                ))}
              </div>
            ) : (
              <div className="g-card">
                <div style={{ fontSize: 15, fontWeight: 600, color: "var(--c-text-title)" }}>结局</div>
                {choiceOutcomes.map((outcome, i) => (
                  <p key={i} style={{ margin: 0, fontSize: 13, lineHeight: 1.7, color: "var(--c-text)" }}>{outcome}</p>
                ))}
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.8, color: "var(--c-text-title)", whiteSpace: "pre-wrap" }}>{story.story.ending}</p>
              </div>
            )}
            <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={finishStory}>
              {hasReadStory(story.story.cardId) ? "看完了" : "看完了（首次看完该卡好感 +1）"}
            </button>
          </>
        ) : null}

        {view === "collection" ? (
          <>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="ui-chip" data-selected={collectionTab === "role" ? "" : undefined} onClick={() => setCollectionTab("role")}>角色（{ownedRoleCards.length + drawnOwnCharacters.length}）</button>
              <button type="button" className="ui-chip" data-selected={collectionTab === "outfit" ? "" : undefined} onClick={() => setCollectionTab("outfit")}>衣服（{ownedOutfits.length}）</button>
            </div>
            {collectionTab === "role" ? (
              ownedRoleCards.length + drawnOwnCharacters.length === 0 ? (
                <div className="ui-empty"><p>还没有抽到角色，去角色池抽一张吧。</p></div>
              ) : (
                <div className="menu-group">
                  {ownedRoleCards.map(char => {
                    const poolId = (char.tags ?? []).find(t => t.startsWith("gacha:"))?.slice("gacha:".length) ?? "";
                    const card = getPoolCharacter(poolId);
                    const read = hasReadStory(poolId);
                    return (
                      <div key={char.id} className="menu-item" style={{ cursor: "default" }}>
                        <span className="ui-avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0 }}>{char.name.slice(0, 1)}</span>
                        <span className="menu-label-group">
                          <span className="menu-label">{char.name}</span>
                          <span className="menu-desc">
                            {card ? <span style={{ color: RARITY_META[card.rarity].color }}><Stars rarity={card.rarity} /></span> : null}
                            {card?.persona ? ` ${card.persona}` : ""}
                          </span>
                        </span>
                        <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "6px 8px", fontSize: 12 }} onClick={() => openStory(poolId, char.name)}>
                          {read ? <Check size={13} /> : <BookOpen size={13} />} 剧情
                        </button>
                      </div>
                    );
                  })}
                  {drawnOwnCharacters.map(char => {
                    const read = hasReadStory(`own:${char.id}`);
                    return (
                      <div key={char.id} className="menu-item" style={{ cursor: "default" }}>
                        {char.avatar ? (
                          <img src={char.avatar} alt={char.name} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                        ) : (
                          <span className="ui-avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0 }}>{char.name.slice(0, 1)}</span>
                        )}
                        <span className="menu-label-group">
                          <span className="menu-label">{char.name}</span>
                          <span className="menu-desc">
                            <span style={{ color: RARITY_META[4].color }}><Stars rarity={4} /></span> 你的角色
                            {char.persona ? ` · ${char.persona}` : ""}
                          </span>
                        </span>
                        <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "6px 8px", fontSize: 12 }} onClick={() => openStory(`own:${char.id}`, char.name)}>
                          {read ? <Check size={13} /> : <BookOpen size={13} />} 剧情
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              ownedOutfits.length === 0 ? (
                <div className="ui-empty"><p>还没有抽到衣服，去服装池抽一件吧。</p></div>
              ) : (
                <div className="menu-group">
                  {ownedOutfits.map(({ instanceId, characterName }) => {
                    const resolved = resolveOutfitInstance(instanceId);
                    if (!resolved) return null;
                    const read = hasReadStory(getStoryIdForCard(resolved.outfitId));
                    return (
                      <div key={instanceId} className="menu-item" style={{ cursor: "default" }}>
                        <span className="menu-icon" style={{ color: "var(--c-icon-active)" }}><Shirt size={20} strokeWidth={1.5} /></span>
                        <span className="menu-label-group">
                          <span className="menu-label">{resolved.name} · {resolved.color}</span>
                          <span className="menu-desc">
                            {characterName} 专属 · <span style={{ color: RARITY_META[resolved.rarity].color }}><Stars rarity={resolved.rarity} /></span>
                          </span>
                        </span>
                        <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "6px 8px", fontSize: 12 }} onClick={() => openStory(resolved.outfitId, `${characterName}·${resolved.name}`)}>
                          {read ? <Check size={13} /> : <BookOpen size={13} />} 剧情
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </>
        ) : null}
      </div>
    </PageShell>
  );
}

export default GachaApp;
