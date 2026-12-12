// components/date/date-app.tsx
// 约会 App：邀约（好感度 ≥50 才同意，10% 概率“今天有事”拒绝；被拒该角色冷却 1 天）→
// 选地点 + 选衣服 → 聊天约会（随机触发 2 个剧情事件，3 选 1）→ 结算（好感/金币/结尾/手记）。
// 视觉：与小手机其他自带 App 一致的默认长相（PageShell + menu-group/g-card/ui-btn 等默认组件）。
import { useEffect, useRef, useState } from "react";
import { Coins, Heart, Mail, MapPin, Shirt, Sparkles, Send, Check } from "lucide-react";
import { PageShell } from "@/components/ui/page-shell";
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

  const coinBadge = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--c-text-title)", fontVariantNumeric: "tabular-nums" }}>
      <Coins size={15} strokeWidth={1.5} /> {coins}
    </span>
  );

  return (
    <PageShell
      title={view === "date" && character ? `和${character.name}约会` : "约会"}
      onBack={() => (view === "home" ? onClose() : view === "date" ? endDate() : setView("home"))}
      rightAction={coinBadge}
    >
      {view === "date" && character && spot ? (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, position: "relative" }}>
          {notice ? <div style={{ padding: "8px 16px 0" }}><div className="g-card" style={{ padding: "10px 14px", fontSize: 12.5, color: "var(--c-text-title)" }}>{notice}</div></div> : null}
          {!bound ? (
            <div style={{ padding: "8px 16px 0", fontSize: 12, lineHeight: 1.6, color: "var(--c-text)" }}>
              还没绑定 API，去 设置 → 绑定管理 → 约会 绑定。没绑定时，TA 会用写好的台词和你约会。
            </div>
          ) : null}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", fontSize: 12.5, color: "var(--c-text)" }}>
            <span>{spot.name} · {spot.vibe}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Heart size={13} strokeWidth={1.5} /> 好感度 {getAffection(character.id)}
            </span>
            {sad ? <span className="ui-badge" data-variant="warning">TA 有点难过（{sadStyle === "emo" ? "emo 中" : "冷淡中"}）</span> : null}
            <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums" }}>{rounds} 轮</span>
          </div>
          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "4px 16px 12px", display: "flex", flexDirection: "column", gap: 10 }}>
            {lines.map((line, i) => line.role === "event" ? (
              <div key={i} style={{ alignSelf: "center", fontSize: 12, color: "var(--c-text)", textAlign: "center", lineHeight: 1.6, padding: "2px 12px" }}>{line.content}</div>
            ) : (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexDirection: line.role === "user" ? "row-reverse" : "row" }}>
                {line.role === "assistant" ? (
                  character.avatar ? (
                    <img src={character.avatar} alt={character.name} style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <span className="ui-avatar" style={{ width: 34, height: 34, fontSize: 14, flexShrink: 0 }}>{character.name.slice(0, 1)}</span>
                  )
                ) : null}
                <div style={{
                  maxWidth: "75%",
                  padding: "9px 13px",
                  borderRadius: 16,
                  fontSize: 14,
                  lineHeight: 1.6,
                  color: "var(--c-text-title)",
                  background: line.role === "user" ? "var(--c-bubble-self)" : "var(--c-bubble-other)",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}>{line.content}</div>
              </div>
            ))}
            {sending ? (
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                {character.avatar ? (
                  <img src={character.avatar} alt={character.name} style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                ) : (
                  <span className="ui-avatar" style={{ width: 34, height: 34, fontSize: 14, flexShrink: 0 }}>{character.name.slice(0, 1)}</span>
                )}
                <div aria-label={`${character.name}正在输入…`} style={{ padding: "9px 13px", borderRadius: 16, fontSize: 14, color: "var(--c-text)", background: "var(--c-bubble-other)", boxShadow: "0 2px 6px rgba(0,0,0,0.02)" }}>…</div>
              </div>
            ) : null}
          </div>
          <div style={{ padding: "0 16px 8px", display: "flex", flexWrap: "wrap", gap: 8 }}>
            {spot.topics.map(topic => (
              <button key={topic} type="button" className="ui-chip" disabled={sending || !!activeEvent} onClick={() => void sendUserMessage(topic)}>{topic}</button>
            ))}
          </div>
          <div style={{ padding: "0 16px 8px", display: "flex", gap: 8 }}>
            {DATE_GIFTS.map(gift => (
              <button key={gift.id} type="button" className="ui-btn ui-btn-outline" style={{ flex: 1, padding: "8px 4px", fontSize: 12, flexDirection: "column", gap: 2 }} disabled={sending || !!activeEvent} onClick={() => sendGift(gift)}>
                <span>{gift.name}</span>
                <span style={{ fontSize: 11, color: "var(--c-text)", fontWeight: 400 }}>{gift.price} 金币 · 好感 +{gift.affection}</span>
              </button>
            ))}
          </div>
          <div style={{ padding: "8px 16px calc(12px + env(safe-area-inset-bottom, 0px))", display: "flex", gap: 8, alignItems: "center", background: "var(--c-panel)", borderTop: "0.5px solid var(--c-panel-border)" }}>
            <input
              className="ui-input"
              style={{ flex: 1, borderRadius: 999 }}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") void sendUserMessage(input); }}
              placeholder="和 TA 说点什么…"
              disabled={sending || !!activeEvent}
            />
            <button type="button" className="ui-btn ui-btn-primary" style={{ padding: "10px 16px" }} disabled={sending || !!activeEvent || !input.trim()} onClick={() => void sendUserMessage(input)}>
              <Send size={15} /> 发送
            </button>
            <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "10px 8px" }} onClick={endDate}>结束</button>
          </div>
          {activeEvent && !eventResult ? (
            <div className="modal-overlay">
              <div className="modal-dialog" style={{ alignItems: "stretch", textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 600, color: "var(--c-text-title)" }}>
                  <Sparkles size={16} strokeWidth={1.5} /> 剧情事件：{activeEvent.title}
                </div>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "var(--c-text)" }}>{activeEvent.description}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {activeEvent.options.map((option, optionIndex) => (
                    <button key={option.label} type="button" className="ui-btn ui-btn-outline" style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => chooseEventOption(option)}>
                      {String.fromCharCode(65 + optionIndex)}. {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {eventResult ? (
            <div className="modal-overlay">
              <div className="modal-dialog" style={{ alignItems: "stretch", textAlign: "left" }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: eventResult.option.sad ? "var(--c-warning)" : "var(--c-success)" }}>
                  {eventResult.option.sad ? "TA 有点难过了…" : `好感 +${eventResult.option.affection}`}
                </div>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7, color: "var(--c-text)" }}>{eventResult.option.result}</p>
                <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={closeEventResult}>继续约会</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="page-menu" style={{ gap: 16, paddingBottom: 24 }}>
          {notice ? <div className="g-card" style={{ padding: "10px 14px", fontSize: 12.5, color: "var(--c-text-title)" }}>{notice}</div> : null}

          {view === "home" ? (
            <>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6, padding: "0 4px" }}>
                <Mail size={15} strokeWidth={1.5} color="#d98aa5" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>好感度到 50，TA 才会答应；被拒绝的话，1 天内不能再约 TA。</span>
              </div>
              {characters.length === 0 ? (
                <div className="ui-empty"><p>还没有角色，先去“角色”页创建一个角色，再回来约会吧。</p></div>
              ) : (
                <div className="menu-group">
                  {characters.map(char => {
                    const affection = getAffection(char.id);
                    const remaining = getInviteCooldownRemainingMs(char.id);
                    return (
                      <div key={char.id} className="menu-item" style={{ cursor: "default" }}>
                        {char.avatar ? (
                          <img src={char.avatar} alt={char.name} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0, boxShadow: "0 0 0 2px rgba(242, 183, 199, 0.55)" }} />
                        ) : (
                          <span className="ui-avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0, boxShadow: "0 0 0 2px rgba(242, 183, 199, 0.55)" }}>{char.name.slice(0, 1)}</span>
                        )}
                        <span className="menu-label-group">
                          <span className="menu-label">{char.name}</span>
                          <span className="menu-desc" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ display: "inline-block", width: 90, height: 4, borderRadius: 999, background: "var(--c-input)", overflow: "hidden" }}>
                              <span style={{ display: "block", width: `${affection}%`, height: "100%", background: "linear-gradient(90deg, #f3b8c7, #e58aa5)", borderRadius: 999 }} />
                            </span>
                            好感 {affection}
                          </span>
                          {remaining > 0 ? <span className="menu-desc">冷却中，{formatCooldown(remaining)}后才能再约</span> : null}
                        </span>
                        <button type="button" className="ui-btn ui-btn-soft-action" style={{ padding: "8px 16px", display: "inline-flex", alignItems: "center", gap: 5 }} disabled={remaining > 0} onClick={() => invite(char)}><Heart size={13} strokeWidth={1.7} color="#d97895" fill="rgba(232, 154, 178, 0.28)" />邀约</button>
                      </div>
                    );
                  })}
                </div>
              )}
              {history.length > 0 ? (
                <div>
                  <p className="card-section-label" style={{ margin: "0 4px 8px" }}>约会记录</p>
                  <div className="menu-group">
                    {history.map(entry => (
                      <div key={entry.id} className="menu-item" style={{ cursor: "default" }}>
                        <span className="menu-label-group">
                          <span className="menu-label">和{entry.characterName}的约会</span>
                          <span className="menu-desc">{entry.rounds} 轮{entry.endingUnlocked ? " · 已解锁结尾" : ""}</span>
                        </span>
                        <span className="menu-right" style={{ fontSize: 12 }}>+{entry.affectionDelta} 好感</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {view === "setup" && character ? (
            <>
              <div className="g-card" style={{ flexDirection: "row", alignItems: "center" }}>
                {character.avatar ? (
                  <img src={character.avatar} alt={character.name} style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                ) : (
                  <span className="ui-avatar" style={{ width: 44, height: 44, fontSize: 18, flexShrink: 0 }}>{character.name.slice(0, 1)}</span>
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: "var(--c-text-title)" }}>{character.name} 答应了</div>
                  <div style={{ fontSize: 12.5, color: "var(--c-text)", marginTop: 2 }}>选个地方，再挑一身衣服，就可以出发了。</div>
                </div>
              </div>

              <div>
                <p className="card-section-label" style={{ margin: "0 4px 8px" }}>约会地点</p>
                <div className="menu-group">
                  {DATE_SPOTS.map(item => (
                    <button key={item.id} type="button" className="menu-item" onClick={() => setSpotId(item.id)}>
                      <span className="menu-icon" style={{ color: "var(--c-icon-active)" }}><MapPin size={20} strokeWidth={1.5} /></span>
                      <span className="menu-label-group">
                        <span className="menu-label">{item.name}</span>
                        <span className="menu-desc">{item.vibe} · 基础好感 +{item.baseAffection} · 绝配{item.bestOutfitName}</span>
                      </span>
                      <span className="menu-right">{spotId === item.id ? <Check size={18} color="var(--c-icon-active)" /> : null}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="card-section-label" style={{ margin: "0 4px 8px" }}>选衣服（{character.name}的衣柜）</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "0 4px" }}>
                  {ownedOutfits.map(instanceId => {
                    const resolved = resolveOutfitInstance(instanceId);
                    if (!resolved) return null;
                    const selected = outfitId === instanceId;
                    return (
                      <button key={instanceId} type="button" className="ui-chip" data-selected={selected ? "" : undefined} onClick={() => setOutfitId(instanceId)}>
                        <Shirt size={13} strokeWidth={1.5} />
                        {resolved.name} · {resolved.color}
                        {spot && resolved.name === spot.bestOutfitName ? " ★绝配" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={startDate}>
                <Heart size={16} strokeWidth={1.5} /> 开始约会
              </button>
            </>
          ) : null}

          {view === "settle" && settle ? (
            <>
              <div className="g-card" style={{ alignItems: "center", textAlign: "center", padding: "24px 16px" }}>
                <div style={{ fontSize: 17, fontWeight: 600, color: "var(--c-text-title)" }}>约会结束</div>
                <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6 }}>
                  和{settle.characterName}在{settle.spotName} · 聊了 {settle.rounds} 轮 · 送了 {settle.gifts} 次礼物
                </div>
              </div>
              <div className="menu-group">
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">地点基础好感</span></span><span className="menu-right">+{settle.baseAffection}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">满 6 轮奖励</span></span><span className="menu-right">+{settle.roundsBonus}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">送礼好感</span></span><span className="menu-right">+{settle.giftAffection}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">剧情事件好感</span></span><span className="menu-right">+{settle.eventAffection}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">绝配服装</span></span><span className="menu-right">+{settle.outfitBonus}</span></div>
                {settle.halved ? (
                  <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-desc">今天第 2 次约 TA，好感减半</span></span></div>
                ) : null}
                <div className="menu-item" style={{ cursor: "default" }}>
                  <span className="menu-label-group"><span className="menu-label" style={{ fontWeight: 600 }}>好感变化</span></span>
                  <span className="menu-right" style={{ fontWeight: 600, color: "var(--c-text-title)" }}>+{settle.total}</span>
                </div>
                <div className="menu-item" style={{ cursor: "default" }}>
                  <span className="menu-label-group"><span className="menu-label" style={{ fontWeight: 600 }}>获得金币</span></span>
                  <span className="menu-right" style={{ fontWeight: 600, color: "var(--c-text-title)" }}>{settle.coinsEarned}</span>
                </div>
              </div>
              {settle.endingUnlocked ? (
                <div className="g-card">
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: 600, color: "var(--c-text-title)" }}>
                    <Sparkles size={16} strokeWidth={1.5} /> 解锁专属结尾「{settle.endingTitle}」
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.8, color: "var(--c-text)" }}>{settle.endingText}</p>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6, padding: "0 4px" }}>
                  小提示：对话满 6 轮且这次好感 +6 以上，就能解锁这个地点的专属结尾。
                </div>
              )}
              <div style={{ fontSize: 12, color: "var(--c-text)", textAlign: "center" }}>这次约会已经写进手记了。</div>
              <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={() => { setCharacters(loadCharacters()); setView("home"); }}>返回</button>
            </>
          ) : null}
        </div>
      )}
    </PageShell>
  );
}

export default DateApp;
