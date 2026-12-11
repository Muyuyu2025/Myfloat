// components/date/date-app.tsx
// 约会 App：邀约（好感度 ≥50 才同意，10% 概率“今天有事”拒绝；被拒该角色冷却 1 天）→
// 选地点 + 选衣服 → 聊天约会（随机触发 2 个剧情事件，3 选 1）→ 结算（好感/金币/结尾/手记）。
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Coins, Gift, Heart, MapPin, Shirt, Sparkles, Clock } from "lucide-react";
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

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: "linear-gradient(180deg,#fff0f5 0%,#ffe4ef 55%,#ffd6e7 100%)", color: "#4a2c35" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid rgba(255,128,171,.35)", background: "rgba(255,255,255,.75)" }}>
        <button type="button" aria-label="返回" onClick={() => (view === "home" ? onClose() : view === "settle" ? setView("home") : view === "date" ? endDate() : setView("home"))} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#d6336c", display: "flex" }}>
          <ChevronLeft size={22} strokeWidth={2.5} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 16 }}>{view === "date" && character ? `和${character.name}约会` : "约会"}</strong>
          {view === "date" && spot ? <div style={{ fontSize: 11, color: "#9c6b7a" }}>{spot.name} · {spot.vibe}</div> : null}
        </div>
        <span style={{ display: "flex", alignItems: "center", gap: 4, background: "#fff", border: "1px solid #ffd0de", borderRadius: 999, padding: "4px 10px", fontSize: 13, fontWeight: 700, color: "#b8860b" }}>
          <Coins size={15} /> {coins}
        </span>
      </header>

      {notice ? (
        <div style={{ margin: "8px 12px 0", background: "#fff", border: "1px solid #ffc2d4", color: "#c2255c", borderRadius: 10, padding: "8px 10px", fontSize: 13 }}>{notice}</div>
      ) : null}

      {view === "home" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, color: "#9c6b7a" }}>选一位角色发出邀约。好感度到 50 TA 才会答应；被拒绝的话，1 天内不能再约 TA。</p>
          {characters.length === 0 ? (
            <div style={{ background: "#fff", borderRadius: 12, padding: 16, fontSize: 14 }}>还没有角色，先去“角色”页创建一个角色，再回来约会吧。</div>
          ) : characters.map(char => {
            const affection = getAffection(char.id);
            const remaining = getInviteCooldownRemainingMs(char.id);
            return (
              <div key={char.id} style={{ background: "#fff", borderRadius: 14, padding: 12, display: "flex", gap: 10, alignItems: "center", boxShadow: "0 2px 8px rgba(214,51,108,.08)" }}>
                {char.avatar ? (
                  <img src={char.avatar} alt={char.name} style={{ width: 48, height: 48, borderRadius: "50%", objectFit: "cover" }} />
                ) : (
                  <span style={{ width: 48, height: 48, borderRadius: "50%", background: "linear-gradient(135deg,#ffb3c6,#ff80ab)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 700 }}>{char.name.slice(0, 1)}</span>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{char.name}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                    <Heart size={13} color="#ff5c8a" fill="#ff5c8a" />
                    <span style={{ height: 6, flex: 1, background: "#ffe0ea", borderRadius: 999, overflow: "hidden", display: "block" }}>
                      <span style={{ display: "block", height: "100%", width: `${affection}%`, background: "linear-gradient(90deg,#ff8fab,#ff5c8a)" }} />
                    </span>
                    <span style={{ fontSize: 12, color: "#9c6b7a" }}>{affection}</span>
                  </div>
                  {remaining > 0 ? <div style={{ fontSize: 11, color: "#c2255c", marginTop: 4 }}>冷却中，{formatCooldown(remaining)}后才能再约</div> : null}
                </div>
                <button
                  type="button"
                  onClick={() => invite(char)}
                  disabled={remaining > 0}
                  style={{ border: "none", borderRadius: 999, padding: "8px 14px", background: remaining > 0 ? "#f1e4e8" : "linear-gradient(135deg,#ff8fab,#ff5c8a)", color: remaining > 0 ? "#9c6b7a" : "#fff", fontWeight: 700, cursor: remaining > 0 ? "not-allowed" : "pointer", fontSize: 13 }}
                >
                  邀约
                </button>
              </div>
            );
          })}
          {history.length > 0 ? (
            <div>
              <h3 style={{ fontSize: 13, color: "#9c6b7a", margin: "4px 0 8px" }}>约会记录</h3>
              {history.map(entry => (
                <div key={entry.id} style={{ background: "rgba(255,255,255,.8)", borderRadius: 10, padding: "8px 10px", fontSize: 12, marginBottom: 6, display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span>和{entry.characterName}的约会 · {entry.rounds} 轮{entry.endingUnlocked ? " · 已解锁结尾" : ""}</span>
                  <span style={{ color: "#d6336c", fontWeight: 700 }}>+{entry.affectionDelta} 好感</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "setup" && character ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 12, fontSize: 14 }}>
            <strong>{character.name}</strong> 答应了你的邀约！选个地方，再挑一身衣服，就可以出发了。
          </div>
          <div>
            <h3 style={{ fontSize: 13, color: "#9c6b7a", margin: "0 0 8px", display: "flex", alignItems: "center", gap: 4 }}><MapPin size={14} /> 约会地点</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {DATE_SPOTS.map(item => (
                <button key={item.id} type="button" onClick={() => setSpotId(item.id)} style={{ textAlign: "left", border: spotId === item.id ? "2px solid #ff5c8a" : "2px solid transparent", background: "#fff", borderRadius: 12, padding: 10, cursor: "pointer" }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</div>
                  <div style={{ fontSize: 11, color: "#9c6b7a", marginTop: 2 }}>{item.vibe}</div>
                  <div style={{ fontSize: 11, color: "#9c6b7a", marginTop: 4 }}>基础好感 +{item.baseAffection} · 绝配{item.bestOutfitName}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 style={{ fontSize: 13, color: "#9c6b7a", margin: "0 0 8px", display: "flex", alignItems: "center", gap: 4 }}><Shirt size={14} /> 选衣服（{character.name}的衣柜）</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ownedOutfits.map(instanceId => {
                const resolved = resolveOutfitInstance(instanceId);
                if (!resolved) return null;
                const selected = outfitId === instanceId;
                return (
                  <button key={instanceId} type="button" onClick={() => setOutfitId(instanceId)} style={{ border: selected ? "2px solid #ff5c8a" : "2px solid #ffd0de", background: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}>
                    {resolved.name} · {resolved.color}
                    {spot && resolved.name === spot.bestOutfitName ? " ★绝配" : ""}
                  </button>
                );
              })}
            </div>
          </div>
          <button type="button" onClick={startDate} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#ff8fab,#ff5c8a)", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
            开始约会
          </button>
        </div>
      ) : null}

      {view === "date" && character && spot ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
          {!bound ? (
            <div style={{ margin: "8px 12px 0", background: "#fff7e6", border: "1px solid #ffd591", color: "#8a5a00", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
              还没绑定 API，去 设置 → 绑定管理 → 约会 绑定。没绑定时，TA 会用写好的台词和你约会。
            </div>
          ) : null}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px" }}>
            <Heart size={14} color="#ff5c8a" fill="#ff5c8a" />
            <span style={{ fontSize: 12, color: "#9c6b7a" }}>好感度 {getAffection(character.id)}</span>
            {sad ? (
              <span style={{ fontSize: 11, background: "#e7e5ff", color: "#5b5bd6", borderRadius: 999, padding: "2px 8px" }}>
                TA 有点难过（{sadStyle === "emo" ? "emo 中" : "冷淡中"}）
              </span>
            ) : null}
            <span style={{ marginLeft: "auto", fontSize: 12, color: "#9c6b7a" }}>{rounds} 轮</span>
          </div>
          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "4px 12px 12px", display: "flex", flexDirection: "column", gap: 8, minHeight: 0 }}>
            {lines.map((line, i) => line.role === "event" ? (
              <div key={i} style={{ alignSelf: "center", background: "rgba(255,255,255,.85)", border: "1px dashed #ffb3c6", borderRadius: 10, padding: "6px 10px", fontSize: 12, color: "#9c6b7a", maxWidth: "90%", textAlign: "center" }}>{line.content}</div>
            ) : (
              <div key={i} style={{ alignSelf: line.role === "user" ? "flex-end" : "flex-start", background: line.role === "user" ? "#ff5c8a" : "#fff", color: line.role === "user" ? "#fff" : "#4a2c35", borderRadius: 14, padding: "8px 12px", fontSize: 14, maxWidth: "82%", lineHeight: 1.5, boxShadow: "0 1px 4px rgba(0,0,0,.06)" }}>{line.content}</div>
            ))}
            {sending ? <div style={{ alignSelf: "flex-start", background: "#fff", borderRadius: 14, padding: "8px 12px", fontSize: 13, color: "#9c6b7a" }}>{character.name}正在输入…</div> : null}
          </div>
          <div style={{ padding: "0 12px 6px", display: "flex", gap: 6, flexWrap: "wrap" }}>
            {spot.topics.map(topic => (
              <button key={topic} type="button" disabled={sending || !!activeEvent} onClick={() => void sendUserMessage(topic)} style={{ border: "1px solid #ffd0de", background: "#fff", borderRadius: 999, padding: "5px 10px", fontSize: 12, cursor: "pointer", color: "#c2255c" }}>{topic}</button>
            ))}
          </div>
          <div style={{ padding: "0 12px 6px", display: "flex", gap: 6 }}>
            {DATE_GIFTS.map(gift => (
              <button key={gift.id} type="button" disabled={sending || !!activeEvent} onClick={() => sendGift(gift)} style={{ flex: 1, border: "1px solid #ffd0de", background: "#fff", borderRadius: 10, padding: "6px 4px", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                <Gift size={13} color="#d6336c" /> {gift.name} 🪙{gift.price} +{gift.affection}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, padding: "0 12px 12px" }}>
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") void sendUserMessage(input); }}
              placeholder="和 TA 说点什么…"
              disabled={sending || !!activeEvent}
              style={{ flex: 1, border: "1px solid #ffd0de", borderRadius: 999, padding: "9px 14px", fontSize: 14, outline: "none", background: "#fff" }}
            />
            <button type="button" disabled={sending || !!activeEvent || !input.trim()} onClick={() => void sendUserMessage(input)} style={{ border: "none", borderRadius: 999, padding: "0 16px", background: "#ff5c8a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>发送</button>
            <button type="button" onClick={endDate} style={{ border: "1px solid #ff5c8a", borderRadius: 999, padding: "0 14px", background: "#fff", color: "#d6336c", fontWeight: 700, cursor: "pointer" }}>结束</button>
          </div>
          {activeEvent && !eventResult ? (
            <div style={{ position: "absolute", inset: 0, background: "rgba(74,44,53,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 10 }}>
              <div style={{ background: "#fff", borderRadius: 16, padding: 16, width: "100%", maxWidth: 340 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#d6336c", fontWeight: 700 }}><Sparkles size={16} /> 剧情事件：{activeEvent.title}</div>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: "10px 0" }}>{activeEvent.description}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {activeEvent.options.map(option => (
                    <button key={option.label} type="button" onClick={() => chooseEventOption(option)} style={{ textAlign: "left", border: "1px solid #ffd0de", background: "#fff5f8", borderRadius: 10, padding: "10px 12px", fontSize: 13, cursor: "pointer", lineHeight: 1.5 }}>{option.label}</button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {eventResult ? (
            <div style={{ position: "absolute", inset: 0, background: "rgba(74,44,53,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 10 }}>
              <div style={{ background: "#fff", borderRadius: 16, padding: 16, width: "100%", maxWidth: 340 }}>
                <div style={{ fontWeight: 700, color: eventResult.option.sad ? "#5b5bd6" : "#d6336c" }}>
                  {eventResult.option.sad ? "TA 有点难过了…" : `好感 +${eventResult.option.affection}`}
                </div>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: "10px 0" }}>{eventResult.option.result}</p>
                <button type="button" onClick={closeEventResult} style={{ width: "100%", border: "none", borderRadius: 10, padding: "10px", background: "#ff5c8a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>继续约会</button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "settle" && settle ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 16, textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#d6336c" }}>约会结束</div>
            <div style={{ fontSize: 13, color: "#9c6b7a", marginTop: 4 }}>和{settle.characterName}在{settle.spotName} · 聊了 {settle.rounds} 轮 · 送了 {settle.gifts} 次礼物</div>
          </div>
          <div style={{ background: "#fff", borderRadius: 14, padding: 14, fontSize: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>地点基础好感</span><span>+{settle.baseAffection}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>满 6 轮奖励</span><span>+{settle.roundsBonus}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>送礼好感</span><span>+{settle.giftAffection}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>剧情事件好感</span><span>+{settle.eventAffection}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>绝配服装</span><span>+{settle.outfitBonus}</span></div>
            {settle.halved ? <div style={{ fontSize: 12, color: "#9c6b7a" }}>今天第 2 次约 TA，好感减半</div> : null}
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #ffe0ea", paddingTop: 8, fontWeight: 800, color: "#d6336c" }}><span>好感变化</span><span>+{settle.total}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>获得金币</span><span style={{ color: "#b8860b" }}>🪙{settle.coinsEarned}</span></div>
          </div>
          {settle.endingUnlocked ? (
            <div style={{ background: "linear-gradient(135deg,#fff0f5,#ffe4ef)", border: "1px solid #ffb3c6", borderRadius: 14, padding: 14 }}>
              <div style={{ fontWeight: 800, color: "#d6336c" }}>解锁专属结尾「{settle.endingTitle}」</div>
              <p style={{ fontSize: 14, lineHeight: 1.6, margin: "8px 0 0" }}>{settle.endingText}</p>
            </div>
          ) : (
            <div style={{ background: "rgba(255,255,255,.7)", borderRadius: 12, padding: 12, fontSize: 12, color: "#9c6b7a" }}>
              小提示：对话满 6 轮且这次好感 +6 以上，就能解锁这个地点的专属结尾。
            </div>
          )}
          <div style={{ fontSize: 12, color: "#9c6b7a", textAlign: "center" }}>这次约会已经写进手记了。</div>
          <button type="button" onClick={() => { setCharacters(loadCharacters()); setView("home"); }} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#ff8fab,#ff5c8a)", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>返回</button>
        </div>
      ) : null}
    </div>
  );
}

export default DateApp;
