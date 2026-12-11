// components/date/date-app.tsx
// 约会 App：邀约（好感度 ≥50 才同意，10% 概率“今天有事”拒绝；被拒该角色冷却 1 天）→
// 选地点 + 选衣服 → 聊天约会（随机触发 2 个剧情事件，3 选 1）→ 结算（好感/金币/结尾/手记）。
// 视觉：与小团子吉祥物同一套粉白粉彩设计语言（styles/cute-apps.css）。
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Coins, Heart, MapPin, Shirt, Sparkles, Clock, Send, Check } from "lucide-react";
import { DATE_ICON } from "@/lib/cute-icon-images";
import { loadCharacters } from "@/lib/character-storage";
import type { Character } from "@/lib/character-types";
import { getAffection, changeAffection } from "@/lib/affection-storage";
import { loadGameCoins, changeGameCoins, GAME_COINS_UPDATED_EVENT } from "@/lib/game-coins";
import { getOwnedOutfitsForCharacter } from "@/lib/wardrobe-storage";
import { resolveOutfitInstance } from "@/lib/gacha-pools";
import { DATE_SPOTS, getDateSpot } from "@/lib/date-spots";
import { pickDateEvents, type DateEvent, type DateEventOption } from "@/lib/date-events";
import {
  countDatesToday,
  getInviteCooldownRemainingMs,
  setInviteCooldown,
  saveDateHistory,
  loadDateHistory,
  DATE_INVITE_MIN_AFFECTION,
} from "@/lib/date-storage";
import { callDateLLM, hasDateBinding, getSadStyle, type DateChatTurn } from "@/lib/date-engine";
import { createDiaryEntry } from "@/lib/diary-entry-storage";

const DATE_GIFTS = [
  { id: "rose", name: "玫瑰", price: 10, affection: 1 },
  { id: "cake", name: "蛋糕", price: 30, affection: 2 },
  { id: "necklace", name: "项链", price: 120, affection: 4 },
];

/* 纯视觉映射：地点小图标 / 礼物小图标 / 衣服颜色色卡 */
const SPOT_EMOJI: Record<string, string> = {
  cafe: "☕",
  festival: "🎆",
  beach: "🌅",
  christmas: "🎄",
};
const DATE_GIFT_EMOJI: Record<string, string> = {
  rose: "🌹",
  cake: "🍰",
  necklace: "📿",
};
const OUTFIT_COLOR_SWATCH: Record<string, string> = {
  "月白": "#f3ead8",
  "樱粉": "#ffb3c6",
  "墨青": "#2f5d5a",
  "经典": "#ffd6e7",
};

type View = "home" | "setup" | "date" | "settle";
type ChatLine = { role: "user" | "assistant" | "event"; content: string };
type SettleInfo = {
  characterName: string;
  spotName: string;
  rounds: number;
  gifts: number;
  baseAffection: number;
  roundsBonus: number;
  giftAffection: number;
  eventAffection: number;
  outfitBonus: number;
  halved: boolean;
  total: number;
  coinsEarned: number;
  endingTitle: string;
  endingText: string;
  endingUnlocked: boolean;
};

function formatCooldown(ms: number): string {
  const hours = Math.ceil(ms / 3600000);
  return hours >= 24 ? "1 天" : `${hours} 小时`;
}

export function DateApp({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<View>("home");
  const [characters, setCharacters] = useState<Character[]>(() => loadCharacters());
  const [coins, setCoins] = useState<number>(() => loadGameCoins());
  const [notice, setNotice] = useState<string | null>(null);
  const [character, setCharacter] = useState<Character | null>(null);
  const [spotId, setSpotId] = useState<string>("cafe");
  const [outfitId, setOutfitId] = useState<string>("default_shirt::经典");
  const [bound, setBound] = useState(false);
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [turns, setTurns] = useState<DateChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [rounds, setRounds] = useState(0);
  const [events, setEvents] = useState<DateEvent[]>([]);
  const [eventIndex, setEventIndex] = useState(0);
  const [activeEvent, setActiveEvent] = useState<DateEvent | null>(null);
  const [eventResult, setEventResult] = useState<{ option: DateEventOption; event: DateEvent } | null>(null);
  const [sad, setSad] = useState(false);
  const [giftsSent, setGiftsSent] = useState(0);
  const [giftAffection, setGiftAffection] = useState(0);
  const [eventAffection, setEventAffection] = useState(0);
  const [fallbackIndex, setFallbackIndex] = useState(0);
  const [settle, setSettle] = useState<SettleInfo | null>(null);
  const [history, setHistory] = useState(() => loadDateHistory().slice(0, 10));

  const turnsRef = useRef<DateChatTurn[]>([]);
  const roundsRef = useRef(0);
  const characterRef = useRef<Character | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onCoins = () => setCoins(loadGameCoins());
    window.addEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
    return () => window.removeEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lines, activeEvent]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  function refreshHistory() {
    setHistory(loadDateHistory().slice(0, 10));
  }

  function invite(selected: Character) {
    const remaining = getInviteCooldownRemainingMs(selected.id);
    if (remaining > 0) {
      setNotice(`${selected.name} 还在拒绝冷却中，${formatCooldown(remaining)}后才能再约 TA。`);
      return;
    }
    const affection = getAffection(selected.id);
    if (affection < DATE_INVITE_MIN_AFFECTION) {
      setInviteCooldown(selected.id);
      setNotice(`${selected.name} 拒绝了你（好感度 ${affection}，需要 ${DATE_INVITE_MIN_AFFECTION}）。1 天内不能再约 TA。`);
      return;
    }
    if (Math.random() < 0.1) {
      setInviteCooldown(selected.id);
      setNotice(`${selected.name} 说“今天有事”，拒绝了你。1 天内不能再约 TA。`);
      return;
    }
    setCharacter(selected);
    characterRef.current = selected;
    setSpotId("cafe");
    setOutfitId("default_shirt::经典");
    setView("setup");
  }

  function startDate() {
    if (!character) return;
    const spot = getDateSpot(spotId);
    if (!spot) return;
    setBound(hasDateBinding(character.id));
    const picked = pickDateEvents(spotId, 2);
    setEvents(picked);
    setEventIndex(0);
    setActiveEvent(null);
    setEventResult(null);
    setSad(false);
    setGiftsSent(0);
    setGiftAffection(0);
    setEventAffection(0);
    setFallbackIndex(0);
    setRounds(0);
    roundsRef.current = 0;
    turnsRef.current = [];
    setTurns([]);
    const outfit = resolveOutfitInstance(outfitId);
    setLines([{ role: "event", content: `你们来到了${spot.name}。${spot.description}` }]);
    setView("date");
    void sendOpening(character, spot, outfit?.name ?? "日常装");
  }

  async function sendOpening(char: Character, spot: NonNullable<ReturnType<typeof getDateSpot>>, outfitName: string) {
    const openingUser: DateChatTurn = { role: "user", content: "（我们到了，开始约会吧）" };
    const nextTurns: DateChatTurn[] = [openingUser];
    turnsRef.current = nextTurns;
    setTurns(nextTurns);
    setSending(true);
    try {
      let reply: string;
      if (hasDateBinding(char.id)) {
        reply = await callDateLLM({ characterId: char.id, spotId: spot.id, outfitName, turns: nextTurns, sad: false });
      } else {
        reply = spot.fallbackLines[0].split("{name}").join(char.name);
        setFallbackIndex(1);
      }
      const openingReply: DateChatTurn = { role: "assistant", content: reply };
      turnsRef.current = [...nextTurns, openingReply];
      setTurns(turnsRef.current);
      setLines(prev => [...prev, { role: "assistant", content: reply }]);
    } catch {
      setLines(prev => [...prev, { role: "assistant", content: `${char.name}笑着看向你：“今天真开心。”` }]);
    } finally {
      setSending(false);
    }
  }

  async function sendUserMessage(text: string) {
    const content = text.trim();
    if (!content || sending || !character || activeEvent) return;
    const spot = getDateSpot(spotId);
    if (!spot) return;
    const userTurn: DateChatTurn = { role: "user", content };
    const nextTurns: DateChatTurn[] = [...turnsRef.current, userTurn];
    turnsRef.current = nextTurns;
    setTurns(nextTurns);
    setLines(prev => [...prev, { role: "user", content }]);
    setInput("");
    const newRounds = roundsRef.current + 1;
    roundsRef.current = newRounds;
    setRounds(newRounds);
    setSending(true);
    try {
      let reply: string;
      if (bound) {
        const outfit = resolveOutfitInstance(outfitId);
        reply = await callDateLLM({
          characterId: character.id,
          spotId: spot.id,
          outfitName: outfit?.name ?? "日常装",
          turns: nextTurns,
          sad,
        });
      } else {
        reply = spot.fallbackLines[fallbackIndex % spot.fallbackLines.length].split("{name}").join(character.name);
        setFallbackIndex(i => i + 1);
      }
      const assistantTurn: DateChatTurn = { role: "assistant", content: reply };
      turnsRef.current = [...nextTurns, assistantTurn];
      setTurns(turnsRef.current);
      setLines(prev => [...prev, { role: "assistant", content: reply }]);
      if ((newRounds === 2 || newRounds === 4) && eventIndex < events.length) {
        setActiveEvent(events[eventIndex]);
      }
    } catch {
      setLines(prev => [...prev, { role: "assistant", content: "TA 忽然走神了，没听清你说什么。" }]);
    } finally {
      setSending(false);
    }
  }

  function chooseEventOption(option: DateEventOption) {
    if (!activeEvent) return;
    setEventAffection(prev => prev + option.affection);
    if (option.sad) setSad(true);
    setEventResult({ option, event: activeEvent });
  }

  function closeEventResult() {
    if (!eventResult) return;
    setLines(prev => [...prev, { role: "event", content: `${eventResult.event.title}：${eventResult.option.result}` }]);
    setEventIndex(i => i + 1);
    setActiveEvent(null);
    setEventResult(null);
  }

  function sendGift(gift: (typeof DATE_GIFTS)[number]) {
    if (!character) return;
    if (giftAffection >= 6) {
      setNotice("这场约会送礼加的好感已经到上限了。");
      return;
    }
    const result = changeGameCoins(-gift.price);
    if (!result.ok) {
      setNotice(result.error || "金币不足。");
      return;
    }
    setCoins(result.balance);
    const add = Math.min(gift.affection, 6 - giftAffection);
    setGiftAffection(prev => prev + add);
    setGiftsSent(prev => prev + 1);
    setLines(prev => [...prev, { role: "event", content: `你送了${character.name}一份${gift.name}（好感 +${add}）` }]);
  }

  function endDate() {
    if (!character) return;
    const spot = getDateSpot(spotId);
    if (!spot) return;
    const outfit = resolveOutfitInstance(outfitId);
    const isSecondToday = countDatesToday(character.id) >= 1;
    const roundsBonus = rounds >= 6 ? 2 : 0;
    const outfitBonus = outfit && outfit.name === spot.bestOutfitName ? 2 : 0;
    let total = spot.baseAffection + roundsBonus + giftAffection + eventAffection + outfitBonus;
    if (isSecondToday) total = Math.floor(total / 2);
    total = Math.max(0, Math.min(10, total));
    changeAffection(character.id, total);
    const coinsEarned = isSecondToday ? 25 : 50;
    changeGameCoins(coinsEarned);
    const endingUnlocked = rounds >= 6 && total >= 6;
    saveDateHistory({
      characterId: character.id,
      characterName: character.name,
      spotId: spot.id,
      outfitId,
      rounds,
      gifts: giftsSent,
      affectionDelta: total,
      endingUnlocked,
      coinsEarned,
    });
    createDiaryEntry({
      characterId: character.id,
      characterName: character.name,
      title: `和${character.name}的${spot.name}约会`,
      body: `和${character.name}在${spot.name}约会。聊了 ${rounds} 轮，送了 ${giftsSent} 次礼物，好感 +${total}。${endingUnlocked ? `解锁了专属结尾「${spot.endingTitle}」：${spot.endingText}` : ""}`,
      mood: total >= 6 ? "开心" : "愉快",
      tags: ["约会", spot.name],
      blocks: [],
      trigger: "manual",
    });
    setSettle({
      characterName: character.name,
      spotName: spot.name,
      rounds,
      gifts: giftsSent,
      baseAffection: spot.baseAffection,
      roundsBonus,
      giftAffection,
      eventAffection,
      outfitBonus,
      halved: isSecondToday,
      total,
      coinsEarned,
      endingTitle: spot.endingTitle,
      endingText: spot.endingText,
      endingUnlocked,
    });
    setView("settle");
    refreshHistory();
  }

  const spot = getDateSpot(spotId);
  const ownedOutfits = character ? getOwnedOutfitsForCharacter(character) : [];
  const sadStyle = character ? getSadStyle(character) : "emo";

  return (
    <div className="ca-app ca-app--date">
      <header className="ca-header">
        <button type="button" aria-label="返回" className="ca-back" onClick={() => (view === "home" ? onClose() : view === "settle" ? setView("home") : view === "date" ? endDate() : setView("home"))}>
          <ChevronLeft size={21} strokeWidth={2.6} />
        </button>
        <img src={DATE_ICON} alt="约会" className="ca-header-mascot" draggable={false} />
        <div className="ca-header-title">
          <strong>{view === "date" && character ? `和${character.name}约会` : "约会"}</strong>
          <div className="ca-header-sub">
            {view === "date" && spot ? `${spot.name} · ${spot.vibe}` : "和喜欢的人去约会吧"}
          </div>
        </div>
        <span className="ca-coin-pill">
          <Coins size={15} /> {coins}
        </span>
      </header>

      {notice ? <div className="ca-notice">{notice}</div> : null}

      {view === "home" ? (
        <div className="ca-scroll">
          <div className="ca-hero">
            <span className="ca-sparkle" style={{ top: 14, right: "38%", fontSize: 15 }}>✦</span>
            <span className="ca-float-heart" style={{ bottom: 10, left: "38%", fontSize: 13 }}>♥</span>
            <span className="ca-float-heart" style={{ bottom: 8, left: "52%", fontSize: 10, animationDelay: "1.2s" }}>♥</span>
            <span className="ca-float-heart" style={{ bottom: 12, right: "18%", fontSize: 12, animationDelay: "2.1s" }}>♥</span>
            <span className="ca-wax-seal">♥</span>
            <div className="ca-hero-row">
              <img src={DATE_ICON} alt="情书信封" className="ca-hero-mascot" draggable={false} />
              <div style={{ minWidth: 0 }}>
                <div className="ca-hero-title">递一封情书给喜欢的人</div>
                <div className="ca-hero-text">选一位角色发出邀约。好感度到 50 TA 才会答应；被拒绝的话，1 天内不能再约 TA。</div>
              </div>
            </div>
          </div>

          {characters.length === 0 ? (
            <div className="ca-empty">还没有角色，先去“角色”页创建一个角色，再回来约会吧。</div>
          ) : characters.map((char, index) => {
            const affection = getAffection(char.id);
            const remaining = getInviteCooldownRemainingMs(char.id);
            return (
              <div key={char.id} className="ca-char-card" style={{ animationDelay: `${index * 60}ms` }}>
                {char.avatar ? (
                  <img src={char.avatar} alt={char.name} className="ca-avatar" style={{ width: 54, height: 54 }} />
                ) : (
                  <span className="ca-avatar-fallback" style={{ width: 54, height: 54, fontSize: 22 }}>{char.name.slice(0, 1)}</span>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ca-char-name">{char.name}</div>
                  <div className="ca-affection" style={{ marginTop: 7 }}>
                    <Heart size={14} color="#e0789a" fill="#e0789a" />
                    <span className="ca-affection-track">
                      <span className="ca-affection-fill" style={{ width: `${affection}%` }} />
                    </span>
                    <span className="ca-affection-num">{affection}</span>
                  </div>
                  {remaining > 0 ? (
                    <span className="ca-cooldown-chip"><Clock size={11} /> 冷却中，{formatCooldown(remaining)}后才能再约</span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="ca-invite-btn"
                  onClick={() => invite(char)}
                  disabled={remaining > 0}
                >
                  <Heart size={14} fill="currentColor" /> 邀约
                </button>
              </div>
            );
          })}

          {history.length > 0 ? (
            <div className="ca-card">
              <h3 className="ca-section-title">约会记录</h3>
              {history.map(entry => (
                <div key={entry.id} className="ca-history-row">
                  <span className="ca-history-main">和{entry.characterName}的约会 · {entry.rounds} 轮{entry.endingUnlocked ? " · 已解锁结尾" : ""}</span>
                  <span className="ca-history-side">+{entry.affectionDelta} 好感</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "setup" && character ? (
        <div className="ca-scroll">
          <div className="ca-hero">
            <span className="ca-sparkle" style={{ top: 12, right: 22, fontSize: 15 }}>✦</span>
            <span className="ca-sparkle" style={{ bottom: 14, right: "34%", fontSize: 12, animationDelay: "0.8s" }}>♥</span>
            <div className="ca-hero-row">
              {character.avatar ? (
                <img src={character.avatar} alt={character.name} className="ca-avatar" style={{ width: 62, height: 62 }} />
              ) : (
                <span className="ca-avatar-fallback" style={{ width: 62, height: 62, fontSize: 26 }}>{character.name.slice(0, 1)}</span>
              )}
              <div style={{ minWidth: 0 }}>
                <div className="ca-hero-title">{character.name} 答应了你的邀约！</div>
                <div className="ca-hero-text">选个地方，再挑一身衣服，就可以出发了。</div>
              </div>
            </div>
          </div>

          <div>
            <h3 className="ca-section-title"><MapPin size={14} /> 约会地点</h3>
            <div className="ca-spot-grid">
              {DATE_SPOTS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSpotId(item.id)}
                  className={`ca-spot-card ca-spot--${item.id}${spotId === item.id ? " ca-spot-card--selected" : ""}`}
                >
                  <div className="ca-spot-head">
                    <span className="ca-spot-emoji">{SPOT_EMOJI[item.id] ?? "💗"}</span>
                    {spotId === item.id ? <span className="ca-spot-check"><Check size={13} strokeWidth={3.2} /></span> : null}
                  </div>
                  <div className="ca-spot-body">
                    <div className="ca-spot-name">{item.name}</div>
                    <span className="ca-spot-vibe">{item.vibe}</span>
                    <div className="ca-spot-meta">
                      基础好感 <b>+{item.baseAffection}</b>
                      <br />绝配{item.bestOutfitName}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="ca-section-title"><Shirt size={14} /> 选衣服（{character.name}的衣柜）</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ownedOutfits.map(instanceId => {
                const resolved = resolveOutfitInstance(instanceId);
                if (!resolved) return null;
                const selected = outfitId === instanceId;
                return (
                  <button
                    key={instanceId}
                    type="button"
                    onClick={() => setOutfitId(instanceId)}
                    className={`ca-chip ca-outfit-chip${selected ? " ca-chip--selected" : ""}`}
                  >
                    <span className="ca-outfit-dot" style={{ background: OUTFIT_COLOR_SWATCH[resolved.color] ?? "#ffc2d4" }} />
                    {resolved.name} · {resolved.color}
                    {spot && resolved.name === spot.bestOutfitName ? <span className="ca-outfit-star">★绝配</span> : null}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="button" onClick={startDate} className="ca-btn ca-btn--primary ca-btn--block">
            <Heart size={17} fill="currentColor" /> 开始约会
          </button>
        </div>
      ) : null}

      {view === "date" && character && spot ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
          {!bound ? (
            <div className="ca-bind-tip">
              还没绑定 API，去 设置 → 绑定管理 → 约会 绑定。没绑定时，TA 会用写好的台词和你约会。
            </div>
          ) : null}
          <div className="ca-date-status">
            <Heart size={14} color="#e0789a" fill="#e0789a" />
            <span>好感度 <b style={{ color: "#b84f74" }}>{getAffection(character.id)}</b></span>
            {sad ? (
              <span className="ca-sad-chip">
                TA 有点难过（{sadStyle === "emo" ? "emo 中" : "冷淡中"}）
              </span>
            ) : null}
            <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>{rounds} 轮</span>
          </div>
          <div ref={scrollRef} className="ca-chat-scroll">
            {lines.map((line, i) => line.role === "event" ? (
              <div key={i} className="ca-event-line">{line.content}</div>
            ) : (
              <div key={i} className={`ca-msg-row${line.role === "user" ? " ca-msg-row--user" : ""}`}>
                {line.role === "assistant" ? (
                  character.avatar ? (
                    <img src={character.avatar} alt={character.name} className="ca-avatar" style={{ width: 34, height: 34 }} />
                  ) : (
                    <span className="ca-avatar-fallback" style={{ width: 34, height: 34, fontSize: 15 }}>{character.name.slice(0, 1)}</span>
                  )
                ) : null}
                <div className={`ca-bubble ${line.role === "user" ? "ca-bubble--user" : "ca-bubble--assistant"}`}>{line.content}</div>
              </div>
            ))}
            {sending ? (
              <div className="ca-msg-row">
                {character.avatar ? (
                  <img src={character.avatar} alt={character.name} className="ca-avatar" style={{ width: 34, height: 34 }} />
                ) : (
                  <span className="ca-avatar-fallback" style={{ width: 34, height: 34, fontSize: 15 }}>{character.name.slice(0, 1)}</span>
                )}
                <div className="ca-bubble ca-bubble--assistant ca-typing" aria-label={`${character.name}正在输入…`}>
                  <span /><span /><span />
                </div>
              </div>
            ) : null}
          </div>
          <div className="ca-topic-row">
            {spot.topics.map(topic => (
              <button key={topic} type="button" className="ca-topic-chip" disabled={sending || !!activeEvent} onClick={() => void sendUserMessage(topic)}>{topic}</button>
            ))}
          </div>
          <div className="ca-gift-row">
            {DATE_GIFTS.map(gift => (
              <button key={gift.id} type="button" className="ca-date-gift" disabled={sending || !!activeEvent} onClick={() => sendGift(gift)}>
                <span className="ca-date-gift-emoji">{DATE_GIFT_EMOJI[gift.id] ?? "🎁"}</span>
                <span className="ca-date-gift-name">{gift.name}</span>
                <span className="ca-date-gift-price">🪙{gift.price} · 好感 +{gift.affection}</span>
              </button>
            ))}
          </div>
          <div className="ca-composer">
            <input
              className="ca-input ca-input--pill"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") void sendUserMessage(input); }}
              placeholder="和 TA 说点什么…"
              disabled={sending || !!activeEvent}
            />
            <button type="button" className="ca-send-btn" disabled={sending || !!activeEvent || !input.trim()} onClick={() => void sendUserMessage(input)}>
              <Send size={15} /> 发送
            </button>
            <button type="button" className="ca-end-btn" onClick={endDate}>结束</button>
          </div>
          {activeEvent && !eventResult ? (
            <div className="ca-modal-backdrop">
              <div className="ca-modal">
                <div className="ca-modal-kicker"><Sparkles size={17} /> 剧情事件：{activeEvent.title}</div>
                <p className="ca-modal-text">{activeEvent.description}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {activeEvent.options.map((option, optionIndex) => (
                    <button key={option.label} type="button" className="ca-option-btn" onClick={() => chooseEventOption(option)}>
                      <span className="ca-option-letter">{String.fromCharCode(65 + optionIndex)}</span>
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {eventResult ? (
            <div className="ca-modal-backdrop">
              <div className="ca-modal">
                <div className={`ca-modal-result-title ${eventResult.option.sad ? "ca-modal-result-title--sad" : "ca-modal-result-title--good"}`}>
                  {eventResult.option.sad ? "TA 有点难过了…" : `好感 +${eventResult.option.affection}`}
                </div>
                <p className="ca-modal-text">{eventResult.option.result}</p>
                <button type="button" className="ca-btn ca-btn--primary ca-btn--block" onClick={closeEventResult}>继续约会</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "settle" && settle ? (
        <div className="ca-scroll">
          <div className="ca-settle-hero">
            <img src={DATE_ICON} alt="情书信封" className="ca-hero-mascot" style={{ width: 76, height: 76, margin: "0 auto 10px", display: "block", position: "relative" }} draggable={false} />
            <div className="ca-settle-title">约会结束</div>
            <div className="ca-settle-sub">和{settle.characterName}在{settle.spotName} · 聊了 {settle.rounds} 轮 · 送了 {settle.gifts} 次礼物</div>
          </div>
          <div className="ca-card">
            <div className="ca-row"><span className="ca-row-label">地点基础好感</span><span className="ca-row-value">+{settle.baseAffection}</span></div>
            <div className="ca-row"><span className="ca-row-label">满 6 轮奖励</span><span className="ca-row-value">+{settle.roundsBonus}</span></div>
            <div className="ca-row"><span className="ca-row-label">送礼好感</span><span className="ca-row-value">+{settle.giftAffection}</span></div>
            <div className="ca-row"><span className="ca-row-label">剧情事件好感</span><span className="ca-row-value">+{settle.eventAffection}</span></div>
            <div className="ca-row"><span className="ca-row-label">绝配服装</span><span className="ca-row-value">+{settle.outfitBonus}</span></div>
            {settle.halved ? <div style={{ fontSize: 12, color: "#b08b97", padding: "3px 0" }}>今天第 2 次约 TA，好感减半</div> : null}
            <div className="ca-row ca-row--total"><span>好感变化</span><span>+{settle.total}</span></div>
            <div className="ca-row"><span className="ca-row-label" style={{ fontWeight: 700 }}>获得金币</span><span className="ca-row-value" style={{ color: "#9a6a00" }}>🪙{settle.coinsEarned}</span></div>
          </div>
          {settle.endingUnlocked ? (
            <div className="ca-ending-card">
              <span className="ca-sparkle" style={{ top: 12, right: 16, fontSize: 15, color: "#f0b429" }}>✦</span>
              <div className="ca-ending-title"><Sparkles size={16} /> 解锁专属结尾「{settle.endingTitle}」</div>
              <p className="ca-ending-text">{settle.endingText}</p>
            </div>
          ) : (
            <div className="ca-empty" style={{ padding: "14px 16px", fontSize: 12.5 }}>
              小提示：对话满 6 轮且这次好感 +6 以上，就能解锁这个地点的专属结尾。
            </div>
          )}
          <div style={{ fontSize: 12, color: "#b08b97", textAlign: "center" }}>这次约会已经写进手记了。</div>
          <button type="button" className="ca-btn ca-btn--primary ca-btn--block" onClick={() => { setCharacters(loadCharacters()); setView("home"); }}>返回</button>
        </div>
      ) : null}
    </div>
  );
}

export default DateApp;
