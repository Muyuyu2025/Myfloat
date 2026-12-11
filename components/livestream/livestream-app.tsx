// components/livestream/livestream-app.tsx
// 嘀哩嘀哩直播间：布局参照 B 站直播间（直播画面区 + 弹幕区 + 礼物栏 + 关注 + 在线人数），
// 图标和图片全部用原创小团子形象，不用 B 站的图和 logo。
// 两种模式：A 角色开播、你看；B 你开播、角色当嘉宾。弹幕、礼物、舰长、SC、关注全都有。
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Coins, Crown, Eye, Gift, Heart, Send, Star, UserPlus, UserCheck } from "lucide-react";
import { loadCharacters } from "@/lib/character-storage";
import type { Character } from "@/lib/character-types";
import { getAffection, changeAffection } from "@/lib/affection-storage";
import { loadGameCoins, changeGameCoins, GAME_COINS_UPDATED_EVENT } from "@/lib/game-coins";
import { createOrGetSession, pushChatMessage } from "@/lib/chat-storage";
import {
  LIVE_GIFTS,
  CAPTAIN_TIERS,
  SC_TIERS,
  SIM_AUDIENCE_NAMES,
  DANMAKU_LINES,
  LIVE_FALLBACK_REPLIES,
  getLiveGift,
  getCaptainTier,
  getScTier,
} from "@/lib/livestream-gifts";
import {
  loadLivestreamHistory,
  saveLivestreamHistory,
  loadLiveFollows,
  isFollowing,
  toggleLiveFollow,
  loadLiveCaptains,
  addLiveCaptain,
  captainDaysLeft,
  type LivestreamHistoryEntry,
  type LiveCaptainRecord,
  type LiveGiftSummary,
  type LiveScRecord,
} from "@/lib/livestream-storage";
import { callLivestreamLLM, hasLivestreamBinding } from "@/lib/livestream-engine";
import { TuanziScene, TuanziIcon } from "@/components/livestream/tuanzi";

type View = "home" | "live" | "settle";
type DanmakuItem = { id: string; name: string; text: string; color?: string; isSystem?: boolean; isMe?: boolean; isGuest?: boolean };
type ScPinned = { text: string; senderName: string; amount: number; expiresAt: number };
type SettleInfo = {
  characterName: string;
  mode: "host" | "guest";
  title: string;
  durationSec: number;
  danmakuCount: number;
  likeCount: number;
  giftsReceived: LiveGiftSummary[];
  coinsEarned: number;
  affectionDelta: number;
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function LivestreamApp({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<View>("home");
  const [characters, setCharacters] = useState<Character[]>(() => loadCharacters());
  const [coins, setCoins] = useState<number>(() => loadGameCoins());
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<"host" | "guest">("host");
  const [character, setCharacter] = useState<Character | null>(null);
  const [title, setTitle] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [guestId, setGuestId] = useState<string>("");
  const [viewerCount, setViewerCount] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [likes, setLikes] = useState(0);
  const [danmaku, setDanmaku] = useState<DanmakuItem[]>([]);
  const [danmakuInput, setDanmakuInput] = useState("");
  const [panel, setPanel] = useState<"gift" | "captain" | "sc" | null>(null);
  const [scText, setScText] = useState("");
  const [scPinned, setScPinned] = useState<ScPinned | null>(null);
  const [giftBanner, setGiftBanner] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [bound, setBound] = useState(false);
  const [myCaptain, setMyCaptain] = useState<LiveCaptainRecord | null>(null);
  const [captains, setCaptains] = useState<LiveCaptainRecord[]>([]);
  const [follows, setFollows] = useState(() => loadLiveFollows());
  const [history, setHistory] = useState<LivestreamHistoryEntry[]>(() => loadLivestreamHistory().slice(0, 8));
  const [settle, setSettle] = useState<SettleInfo | null>(null);

  const danmakuRef = useRef<DanmakuItem[]>([]);
  const danmakuCountRef = useRef(0);
  const userGiftCountRef = useRef(0);
  const incomeRef = useRef(0);
  const giftsReceivedRef = useRef<Record<string, LiveGiftSummary>>({});
  const scListRef = useRef<LiveScRecord[]>([]);
  const captainsRef = useRef<LiveCaptainRecord[]>([]);
  const fallbackIndexRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const intervalsRef = useRef<ReturnType<typeof setInterval>[]>([]);
  const startedAtRef = useRef<string>("");
  const viewRef = useRef<View>("home");
  const modeRef = useRef<"host" | "guest">("host");
  const characterRef = useRef<Character | null>(null);
  const boundRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  viewRef.current = view;
  modeRef.current = mode;
  characterRef.current = character;
  boundRef.current = bound;

  useEffect(() => {
    const onCoins = () => setCoins(loadGameCoins());
    window.addEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
    return () => window.removeEventListener(GAME_COINS_UPDATED_EVENT, onCoins);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [danmaku]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!giftBanner) return;
    const timer = setTimeout(() => setGiftBanner(null), 3000);
    return () => clearTimeout(timer);
  }, [giftBanner]);

  function clearTimers() {
    timersRef.current.forEach(clearTimeout);
    intervalsRef.current.forEach(clearInterval);
    timersRef.current = [];
    intervalsRef.current = [];
  }

  function pushDanmaku(item: Omit<DanmakuItem, "id">) {
    const full = { ...item, id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}` };
    danmakuRef.current = [...danmakuRef.current.slice(-49), full];
    setDanmaku(danmakuRef.current);
  }

  function fallbackReply(char: Character): string {
    const line = LIVE_FALLBACK_REPLIES[fallbackIndexRef.current % LIVE_FALLBACK_REPLIES.length];
    fallbackIndexRef.current += 1;
    return line;
  }

  async function replyToDanmaku(char: Character, userText: string) {
    const recent = danmakuRef.current.filter(d => !d.isSystem).slice(-5).map(d => `${d.name}：${d.text}`);
    try {
      if (boundRef.current) {
        const reply = await callLivestreamLLM({
          characterId: char.id,
          title: title || `${char.name}的直播间`,
          recentDanmaku: recent,
          userDanmaku: userText,
        });
        pushDanmaku({ name: char.name, text: reply });
      } else {
        pushDanmaku({ name: char.name, text: fallbackReply(char) });
      }
    } catch {
      pushDanmaku({ name: char.name, text: fallbackReply(char) });
    }
  }

  function scheduleSimDanmaku() {
    const timer = setTimeout(() => {
      if (viewRef.current !== "live") return;
      const char = characterRef.current;
      if (!char) return;
      // B 模式下嘉宾角色也会发弹幕
      if (modeRef.current === "guest" && Math.random() < 0.3) {
        const line = pick(DANMAKU_LINES).text;
        pushDanmaku({ name: char.name, text: line, isGuest: true });
      } else {
        const line = pick(DANMAKU_LINES);
        pushDanmaku({ name: pick(SIM_AUDIENCE_NAMES), text: line.text });
      }
      danmakuCountRef.current += 1;
      scheduleSimDanmaku();
    }, randomInt(8000, 15000));
    timersRef.current.push(timer);
  }

  function scheduleSimGift() {
    const timer = setTimeout(() => {
      if (viewRef.current !== "live") return;
      const smallGifts = LIVE_GIFTS.slice(0, 3);
      const gift = pick(smallGifts);
      const sender = pick(SIM_AUDIENCE_NAMES);
      incomeRef.current += gift.price;
      const prev = giftsReceivedRef.current[gift.id];
      giftsReceivedRef.current[gift.id] = {
        giftId: gift.id,
        count: (prev?.count ?? 0) + 1,
        coins: (prev?.coins ?? 0) + gift.price,
      };
      pushDanmaku({ name: "系统", text: `${sender} 送出了${gift.icon}${gift.name}`, isSystem: true });
      // 模拟观众偶尔开通舰长
      if (Math.random() < 0.08) {
        const tier = CAPTAIN_TIERS[0];
        const record: LiveCaptainRecord = {
          tier: tier.id,
          name: sender,
          openedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + tier.days * 24 * 60 * 60 * 1000).toISOString(),
        };
        captainsRef.current = [record, ...captainsRef.current];
        setCaptains(captainsRef.current);
        pushDanmaku({ name: "系统", text: `${sender} 开通了${tier.name}！`, isSystem: true });
      }
      scheduleSimGift();
    }, randomInt(30000, 60000));
    timersRef.current.push(timer);
  }

  function startLive(selectedMode: "host" | "guest", char: Character, liveTitle: string) {
    setMode(selectedMode);
    modeRef.current = selectedMode;
    setCharacter(char);
    characterRef.current = char;
    setTitle(liveTitle || (selectedMode === "host" ? `${char.name}的直播间` : "我的直播间"));
    setBound(hasLivestreamBinding(char.id));
    boundRef.current = hasLivestreamBinding(char.id);
    setViewerCount(randomInt(30, 80));
    setDurationSec(0);
    startedAtRef.current = new Date().toISOString();
    setLikes(0);
    danmakuRef.current = [];
    setDanmaku([]);
    danmakuCountRef.current = 0;
    userGiftCountRef.current = 0;
    incomeRef.current = 0;
    giftsReceivedRef.current = {};
    scListRef.current = [];
    captainsRef.current = loadLiveCaptains().filter(c => captainDaysLeft(c) > 0);
    setCaptains(captainsRef.current);
    setScPinned(null);
    setGiftBanner(null);
    setPanel(null);
    setFollowing(isFollowing(char.id));
    setMyCaptain(null);
    setView("live");
    viewRef.current = "live";

    const durationTimer = setInterval(() => setDurationSec(s => s + 1), 1000);
    intervalsRef.current.push(durationTimer);
    const viewerTimer = setInterval(() => {
      setViewerCount(prev => Math.max(20, Math.min(200, prev + randomInt(-5, 5))));
    }, 10000);
    intervalsRef.current.push(viewerTimer);
    scheduleSimDanmaku();
    scheduleSimGift();
    pushDanmaku({ name: "系统", text: selectedMode === "host" ? `${char.name}开播啦，大家快来聊天！` : `你开播啦，${char.name}来当嘉宾！`, isSystem: true });
  }

  function sendDanmaku() {
    const text = danmakuInput.trim();
    if (!text || !character) return;
    pushDanmaku({ name: "你", text, isMe: true });
    danmakuCountRef.current += 1;
    setDanmakuInput("");
    void replyToDanmaku(character, text);
  }

  function sendGift(giftId: string) {
    const gift = getLiveGift(giftId);
    if (!gift || !character) return;
    const result = changeGameCoins(-gift.price);
    if (!result.ok) {
      setNotice(result.error || "金币不足。");
      return;
    }
    setCoins(result.balance);
    userGiftCountRef.current += 1;
    setGiftBanner(`你送出了${gift.icon}${gift.name}`);
    pushDanmaku({ name: "系统", text: `你送出了${gift.icon}${gift.name}`, isSystem: true });
    try {
      const session = createOrGetSession(character.id);
      pushChatMessage({
        sessionId: session.id,
        role: "user",
        content: "",
        mediaType: "gift",
        mediaData: {
          giftName: gift.name,
          giftMerchantLabel: "直播间",
          giftPriceLabel: `🪙${gift.price}`,
          giftSentAt: new Date().toISOString(),
          senderName: "你",
          recipientName: character.name,
        },
      });
    } catch {
      // 聊天写入失败不影响直播
    }
  }

  function openCaptain(tierId: string) {
    const tier = getCaptainTier(tierId);
    if (!tier || !character) return;
    const result = changeGameCoins(-tier.price);
    if (!result.ok) {
      setNotice(result.error || "金币不足。");
      return;
    }
    setCoins(result.balance);
    const record: LiveCaptainRecord = {
      tier: tier.id,
      name: "你",
      openedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + tier.days * 24 * 60 * 60 * 1000).toISOString(),
    };
    addLiveCaptain(record);
    captainsRef.current = [record, ...captainsRef.current];
    setCaptains(captainsRef.current);
    setMyCaptain(record);
    pushDanmaku({ name: "系统", text: `你开通了${tier.name}！`, isSystem: true });
    setGiftBanner(`你开通了${tier.name}，30 天有效！`);
    setPanel(null);
  }

  function sendSc(tierId: string) {
    const tier = getScTier(tierId);
    if (!tier || !character) return;
    const text = scText.trim();
    if (!text) {
      setNotice("先写一句醒目留言再发送。");
      return;
    }
    const result = changeGameCoins(-tier.price);
    if (!result.ok) {
      setNotice(result.error || "金币不足。");
      return;
    }
    setCoins(result.balance);
    scListRef.current = [...scListRef.current, { amount: tier.price, text }];
    setScPinned({ text, senderName: "你", amount: tier.price, expiresAt: Date.now() + tier.seconds * 1000 });
    pushDanmaku({ name: "系统", text: `你发送了 SC 醒目留言（🪙${tier.price}）`, isSystem: true });
    setScText("");
    setPanel(null);
  }

  function toggleFollow() {
    if (!character) return;
    const nowFollowing = toggleLiveFollow(character.id, character.name);
    setFollowing(nowFollowing);
    setFollows(loadLiveFollows());
  }

  function endLive() {
    if (!character) return;
    clearTimers();
    const duration = durationSec;
    const affectionDelta = Math.min(
      8,
      Math.min(3, Math.floor(duration / 600)) + Math.min(5, userGiftCountRef.current) + Math.min(2, Math.floor(danmakuCountRef.current / 20)),
    );
    changeAffection(character.id, affectionDelta);
    const income = incomeRef.current;
    if (income > 0) changeGameCoins(income);
    saveLivestreamHistory({
      mode,
      characterId: character.id,
      characterName: character.name,
      title: title || `${character.name}的直播间`,
      durationSec: duration,
      danmakuCount: danmakuCountRef.current,
      likeCount: likes,
      giftsReceived: Object.values(giftsReceivedRef.current),
      captains: captainsRef.current,
      scMessages: scListRef.current,
      coinsEarned: income,
      affectionDelta,
      startedAt: startedAtRef.current || new Date().toISOString(),
    });
    setSettle({
      characterName: character.name,
      mode,
      title: title || `${character.name}的直播间`,
      durationSec: duration,
      danmakuCount: danmakuCountRef.current,
      likeCount: likes,
      giftsReceived: Object.values(giftsReceivedRef.current),
      coinsEarned: income,
      affectionDelta,
    });
    setHistory(loadLivestreamHistory().slice(0, 8));
    setView("settle");
    viewRef.current = "settle";
  }

  const guestChar = mode === "guest" ? character : null;
  const scRemaining = scPinned ? Math.max(0, Math.ceil((scPinned.expiresAt - Date.now()) / 1000)) : 0;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: "#fff5f8", color: "#3a2b30" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid #ffd0de", background: "#fff" }}>
        <button type="button" aria-label="返回" onClick={() => (view === "home" ? onClose() : view === "live" ? endLive() : setView("home"))} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#d6336c", display: "flex" }}>
          <ChevronLeft size={22} strokeWidth={2.5} />
        </button>
        <TuanziIcon style={{ width: 30, height: 30 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 16 }}>嘀哩嘀哩</strong>
          {view === "live" ? <div style={{ fontSize: 11, color: "#9c6b7a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div> : <div style={{ fontSize: 11, color: "#9c6b7a" }}>直播间</div>}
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
          <div style={{ background: "linear-gradient(135deg,#ffe4ef,#ffd6e7)", borderRadius: 14, padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
            <TuanziIcon style={{ width: 56, height: 56 }} />
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>
              <strong>欢迎来到嘀哩嘀哩直播间</strong>
              <br />角色开播你来看，或者你开播、角色来当嘉宾，都可以。
            </div>
          </div>

          <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>🎙️ 角色开播 · 你看</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {characters.map(char => (
                <button key={char.id} type="button" onClick={() => setSelectedId(char.id)} style={{ border: selectedId === char.id ? "2px solid #ff5c8a" : "2px solid #ffd0de", background: "#fff", borderRadius: 999, padding: "5px 10px", fontSize: 13, cursor: "pointer" }}>{char.name}</button>
              ))}
            </div>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="直播间标题（默认：{名字}的直播间）" style={{ width: "100%", border: "1px solid #ffd0de", borderRadius: 10, padding: "9px 12px", fontSize: 13, outline: "none", boxSizing: "border-box", marginBottom: 8 }} />
            <button
              type="button"
              disabled={!selectedId}
              onClick={() => { const char = characters.find(c => c.id === selectedId); if (char) startLive("host", char, title); }}
              style={{ width: "100%", border: "none", borderRadius: 10, padding: "10px", background: selectedId ? "linear-gradient(135deg,#ff8fab,#ff5c8a)" : "#f1e4e8", color: selectedId ? "#fff" : "#9c6b7a", fontWeight: 700, cursor: selectedId ? "pointer" : "not-allowed" }}
            >
              开播
            </button>
          </div>

          <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>📹 我开播 · 角色当嘉宾</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {characters.map(char => (
                <button key={char.id} type="button" onClick={() => setGuestId(char.id)} style={{ border: guestId === char.id ? "2px solid #ff5c8a" : "2px solid #ffd0de", background: "#fff", borderRadius: 999, padding: "5px 10px", fontSize: 13, cursor: "pointer" }}>{char.name} 当嘉宾</button>
              ))}
            </div>
            <button
              type="button"
              disabled={!guestId}
              onClick={() => { const char = characters.find(c => c.id === guestId); if (char) startLive("guest", char, title || "我的直播间"); }}
              style={{ width: "100%", border: "none", borderRadius: 10, padding: "10px", background: guestId ? "linear-gradient(135deg,#ff8fab,#ff5c8a)" : "#f1e4e8", color: guestId ? "#fff" : "#9c6b7a", fontWeight: 700, cursor: guestId ? "pointer" : "not-allowed" }}
            >
              我要开播
            </button>
          </div>

          {follows.length > 0 ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>我的关注</div>
              {follows.map(follow => (
                <div key={follow.characterId} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", fontSize: 13 }}>
                  <span>{follow.characterName}</span>
                  <button type="button" onClick={() => { const char = characters.find(c => c.id === follow.characterId); if (char) { setSelectedId(char.id); startLive("host", char, `${char.name}的直播间`); } }} style={{ border: "1px solid #ffd0de", background: "#fff5f8", borderRadius: 999, padding: "4px 12px", fontSize: 12, cursor: "pointer", color: "#d6336c" }}>进直播间</button>
                </div>
              ))}
            </div>
          ) : null}

          {history.length > 0 ? (
            <div style={{ background: "#fff", borderRadius: 14, padding: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>直播记录</div>
              {history.map(entry => (
                <div key={entry.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", fontSize: 12, borderTop: "1px solid #ffeef3" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.mode === "guest" ? "我开播" : `${entry.characterName}开播`} · {entry.title}</span>
                  <span style={{ color: "#d6336c", fontWeight: 700, flexShrink: 0 }}>+{entry.affectionDelta} 好感</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "live" && character ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
          <TuanziScene label={mode === "host" ? `${character.name}的直播画面` : "你的直播画面"} />
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#fff", borderBottom: "1px solid #ffe0ea" }}>
            <span style={{ background: "#ff5c8a", color: "#fff", borderRadius: 4, fontSize: 11, fontWeight: 800, padding: "2px 6px" }}>LIVE</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {mode === "host" ? character.name : "你"} · {title}
              </div>
              <div style={{ fontSize: 11, color: "#9c6b7a", display: "flex", gap: 10 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}><Eye size={12} /> {viewerCount} 人在看</span>
                <span>{formatDuration(durationSec)}</span>
                {guestChar ? <span>嘉宾：{guestChar.name}</span> : null}
                <span>好感 {getAffection(character.id)}</span>
              </div>
            </div>
            <button type="button" onClick={toggleFollow} style={{ border: "none", borderRadius: 999, padding: "6px 12px", background: following ? "#f1e4e8" : "#ff5c8a", color: following ? "#9c6b7a" : "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              {following ? <><UserCheck size={13} /> 已关注</> : <><UserPlus size={13} /> 关注</>}
            </button>
          </div>
          {!bound ? (
            <div style={{ margin: "8px 12px 0", background: "#fff7e6", border: "1px solid #ffd591", color: "#8a5a00", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
              还没绑定 API，去 设置 → 绑定管理 → 直播间 绑定。没绑定时，{character.name}会用写好的回复和弹幕互动。
            </div>
          ) : null}
          {scPinned && scRemaining > 0 ? (
            <div style={{ margin: "8px 12px 0", background: "linear-gradient(135deg,#fff3cd,#ffe69b)", border: "1px solid #f0c040", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
              <strong style={{ color: "#8a5a00" }}>SC 醒目留言 · {scRemaining}秒</strong>
              <div>{scPinned.senderName}：{scPinned.text}</div>
            </div>
          ) : null}
          {giftBanner ? (
            <div style={{ position: "absolute", top: 150, left: 0, right: 0, textAlign: "center", zIndex: 5, pointerEvents: "none" }}>
              <span style={{ background: "rgba(255,92,138,.92)", color: "#fff", borderRadius: 999, padding: "6px 14px", fontSize: 13, fontWeight: 700 }}>🎉 {giftBanner}</span>
            </div>
          ) : null}
          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", padding: "8px 12px", display: "flex", flexDirection: "column", gap: 6, minHeight: 0 }}>
            {danmaku.map(item => item.isSystem ? (
              <div key={item.id} style={{ alignSelf: "center", fontSize: 11, color: "#9c6b7a", background: "rgba(255,255,255,.7)", borderRadius: 999, padding: "2px 10px" }}>{item.text}</div>
            ) : (
              <div key={item.id} style={{ fontSize: 13, lineHeight: 1.5 }}>
                <span style={{ color: item.isMe ? "#d6336c" : item.isGuest ? "#7c3aed" : "#5b8def", fontWeight: 700 }}>{item.name}：</span>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
          <div style={{ padding: "0 12px 6px", display: "flex", gap: 6 }}>
            <button type="button" onClick={() => setLikes(l => l + 1)} style={{ border: "1px solid #ffd0de", background: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Heart size={15} color="#ff5c8a" fill={likes > 0 ? "#ff5c8a" : "none"} /> {likes}
            </button>
            <button type="button" onClick={() => setPanel(panel === "gift" ? null : "gift")} style={{ border: "1px solid #ffd0de", background: panel === "gift" ? "#ffe4ef" : "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Gift size={15} color="#d6336c" /> 礼物
            </button>
            <button type="button" onClick={() => setPanel(panel === "captain" ? null : "captain")} style={{ border: "1px solid #ffd0de", background: panel === "captain" ? "#ede9fe" : "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Crown size={15} color="#9333ea" /> 舰长
            </button>
            <button type="button" onClick={() => setPanel(panel === "sc" ? null : "sc")} style={{ border: "1px solid #ffd0de", background: panel === "sc" ? "#fff3cd" : "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Star size={15} color="#d97706" /> SC
            </button>
            <button type="button" onClick={endLive} style={{ marginLeft: "auto", border: "none", borderRadius: 999, padding: "6px 14px", background: "#3a2b30", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>下播</button>
          </div>
          {panel === "gift" ? (
            <div style={{ padding: "10px 12px", background: "#fff", borderTop: "1px solid #ffe0ea", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              {LIVE_GIFTS.map(gift => (
                <button key={gift.id} type="button" onClick={() => sendGift(gift.id)} style={{ border: "1px solid #ffd0de", background: "#fff5f8", borderRadius: 12, padding: "10px 4px", cursor: "pointer" }}>
                  <div style={{ fontSize: 22 }}>{gift.icon}</div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>{gift.name}</div>
                  <div style={{ fontSize: 11, color: "#b8860b" }}>🪙{gift.price}</div>
                </button>
              ))}
            </div>
          ) : null}
          {panel === "captain" ? (
            <div style={{ padding: "10px 12px", background: "#fff", borderTop: "1px solid #ffe0ea", display: "flex", flexDirection: "column", gap: 8 }}>
              {CAPTAIN_TIERS.map(tier => (
                <div key={tier.id} style={{ display: "flex", alignItems: "center", gap: 8, border: `1px solid ${tier.color}44`, borderRadius: 12, padding: "10px 12px" }}>
                  <Crown size={20} color={tier.color} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: tier.color }}>{tier.name}</div>
                    <div style={{ fontSize: 11, color: "#9c6b7a" }}>专属弹幕颜色 · 进场横幅 · 专属表情包 · {tier.days} 天</div>
                  </div>
                  <button type="button" onClick={() => openCaptain(tier.id)} style={{ border: "none", borderRadius: 999, padding: "6px 12px", background: tier.color, color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>🪙{tier.price} 开通</button>
                </div>
              ))}
              {captains.length > 0 ? (
                <div style={{ fontSize: 12, color: "#9c6b7a" }}>
                  舰长列表：{captains.map(c => `${c.name}（${CAPTAIN_TIERS.find(t => t.id === c.tier)?.name ?? c.tier}，剩 ${captainDaysLeft(c)} 天）`).join("、")}
                </div>
              ) : null}
              {myCaptain ? <div style={{ fontSize: 12, color: "#9333ea" }}>你已开通{CAPTAIN_TIERS.find(t => t.id === myCaptain.tier)?.name}，剩余 {captainDaysLeft(myCaptain)} 天。</div> : null}
            </div>
          ) : null}
          {panel === "sc" ? (
            <div style={{ padding: "10px 12px", background: "#fff", borderTop: "1px solid #ffe0ea", display: "flex", flexDirection: "column", gap: 8 }}>
              <input value={scText} onChange={e => setScText(e.target.value)} placeholder="写一句醒目留言…" style={{ border: "1px solid #ffd0de", borderRadius: 10, padding: "9px 12px", fontSize: 13, outline: "none" }} />
              {SC_TIERS.map(tier => (
                <button key={tier.id} type="button" onClick={() => sendSc(tier.id)} style={{ border: "1px solid #f0c040", background: "#fffbe6", borderRadius: 10, padding: "8px 12px", fontSize: 13, cursor: "pointer", textAlign: "left" }}>
                  <Star size={13} color="#d97706" /> {tier.label}
                </button>
              ))}
            </div>
          ) : null}
          <div style={{ display: "flex", gap: 8, padding: "0 12px 12px" }}>
            <input
              value={danmakuInput}
              onChange={e => setDanmakuInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") sendDanmaku(); }}
              placeholder="发一条弹幕…"
              style={{ flex: 1, border: "1px solid #ffd0de", borderRadius: 999, padding: "9px 14px", fontSize: 14, outline: "none", background: "#fff" }}
            />
            <button type="button" disabled={!danmakuInput.trim()} onClick={sendDanmaku} style={{ border: "none", borderRadius: 999, padding: "0 16px", background: "#ff5c8a", color: "#fff", fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
              <Send size={15} /> 发送
            </button>
          </div>
        </div>
      ) : null}

      {view === "settle" && settle ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ background: "#fff", borderRadius: 16, padding: 16, textAlign: "center" }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#d6336c" }}>下播啦</div>
            <div style={{ fontSize: 13, color: "#9c6b7a", marginTop: 4 }}>{settle.mode === "guest" ? "我开播" : `${settle.characterName}开播`} · {settle.title}</div>
          </div>
          <div style={{ background: "#fff", borderRadius: 14, padding: 14, fontSize: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>直播时长</span><span>{formatDuration(settle.durationSec)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>弹幕条数</span><span>{settle.danmakuCount}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>点赞数</span><span>{settle.likeCount}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>观众送礼收入</span><span style={{ color: "#b8860b", fontWeight: 700 }}>🪙{settle.coinsEarned}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #ffe0ea", paddingTop: 8, fontWeight: 800, color: "#d6336c" }}><span>好感变化</span><span>+{settle.affectionDelta}</span></div>
          </div>
          {settle.giftsReceived.length > 0 ? (
            <div style={{ background: "rgba(255,255,255,.8)", borderRadius: 12, padding: 12, fontSize: 12, color: "#9c6b7a" }}>
              观众送礼：{settle.giftsReceived.map(g => `${getLiveGift(g.giftId)?.name ?? g.giftId}×${g.count}`).join("、")}
            </div>
          ) : null}
          <button type="button" onClick={() => { setCharacters(loadCharacters()); setFollows(loadLiveFollows()); setHistory(loadLivestreamHistory().slice(0, 8)); setView("home"); }} style={{ border: "none", borderRadius: 12, padding: "12px", background: "linear-gradient(135deg,#ff8fab,#ff5c8a)", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>返回</button>
        </div>
      ) : null}
    </div>
  );
}

export default LivestreamApp;
