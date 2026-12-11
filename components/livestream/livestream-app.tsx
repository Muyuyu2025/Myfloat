// components/livestream/livestream-app.tsx
// 嘀哩嘀哩直播间：布局参照 B 站直播间（直播画面区 + 弹幕区 + 礼物栏 + 关注 + 在线人数），
// 图标和图片全部用原创小团子形象，不用 B 站的图和 logo。
// 两种模式：A 角色开播、你看；B 你开播、角色当嘉宾。弹幕、礼物、舰长、SC、关注全都有。
// 视觉：B 站式直播间布局（主播信息 + 小团子画面区 + 飞过画面的弹幕 + 弹幕列表 + 礼物栏），配色保持轻。
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Coins, Crown, Eye, Gift, Heart, Send, Star, UserPlus, UserCheck } from "lucide-react";
import { PageShell } from "@/components/ui/page-shell";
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
import { LIVESTREAM_MASCOT_IMAGE } from "@/lib/livestream-mascot";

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

const DANMAKU_NAME_COLORS = ["#7aa7c7", "#c48bb8", "#7fb59a", "#c49a6c", "#8d94c9", "#b57f8e"];

function danmakuNameColor(item: DanmakuItem, characterName: string): string {
  if (item.isMe) return "#df7f9c";
  if (item.name === characterName) return item.isGuest ? "#9a7fc4" : "#5b9bd5";
  let hash = 0;
  for (let i = 0; i < item.name.length; i += 1) hash = (hash * 31 + item.name.charCodeAt(i)) >>> 0;
  return DANMAKU_NAME_COLORS[hash % DANMAKU_NAME_COLORS.length];
}

function flyingDanmakuStyle(item: DanmakuItem, index: number): CSSProperties {
  let hash = 0;
  for (let i = 0; i < item.id.length; i += 1) hash = (hash * 33 + item.id.charCodeAt(i)) >>> 0;
  const lane = (hash + index) % 5;
  return {
    top: 18 + lane * 30,
    animationDuration: `${8 + (hash % 4)}s`,
  };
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
  const [panel, setPanel] = useState<"captain" | "sc" | null>(null);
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

  const coinBadge = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 13, color: "var(--c-text-title)", fontVariantNumeric: "tabular-nums" }}>
      <Coins size={15} strokeWidth={1.5} /> {coins}
    </span>
  );

  const characterRow = (char: Character, selected: boolean, rightText: string, onSelect: () => void) => (
    <button key={char.id} type="button" className="menu-item" onClick={onSelect}>
      {char.avatar ? (
        <img src={char.avatar} alt={char.name} style={{ width: 40, height: 40, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
      ) : (
        <span className="ui-avatar" style={{ width: 40, height: 40, fontSize: 16, flexShrink: 0 }}>{char.name.slice(0, 1)}</span>
      )}
      <span className="menu-label-group"><span className="menu-label">{char.name}</span></span>
      <span className="menu-right" style={{ fontSize: 12, gap: 6 }}>
        {rightText}
        {selected ? <Check size={18} color="var(--c-icon-active)" /> : null}
      </span>
    </button>
  );

  return (
    <PageShell
      title="嘀哩嘀哩"
      onBack={() => (view === "home" ? onClose() : view === "live" ? endLive() : setView("home"))}
      rightAction={coinBadge}
    >
      {view === "live" && character ? (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, position: "relative" }}>
          {notice ? <div style={{ padding: "8px 16px 0" }}><div className="g-card" style={{ padding: "10px 14px", fontSize: 12.5, color: "var(--c-text-title)" }}>{notice}</div></div> : null}

          <style>{`
            .dili-flying-danmaku {
              position: absolute;
              left: 0;
              z-index: 3;
              max-width: 78%;
              overflow: hidden;
              padding: 3px 10px;
              border: 0.5px solid rgba(255, 255, 255, 0.72);
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.74);
              box-shadow: 0 2px 10px rgba(190, 130, 150, 0.12);
              color: #5b4a52;
              font-size: 13px;
              font-weight: 600;
              line-height: 1.35;
              text-overflow: ellipsis;
              white-space: nowrap;
              pointer-events: none;
              animation-name: dili-danmaku-fly;
              animation-timing-function: linear;
              animation-fill-mode: forwards;
              will-change: transform;
            }
            @keyframes dili-danmaku-fly {
              from { transform: translateX(100cqw); }
              to { transform: translateX(-110%); }
            }
            @media (prefers-reduced-motion: reduce) {
              .dili-flying-danmaku { display: none; }
            }
          `}</style>

          <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", background: "rgba(255, 252, 250, 0.96)", borderBottom: "0.5px solid var(--c-panel-border)", flexShrink: 0 }}>
            {character.avatar ? (
              <img src={character.avatar} alt={character.name} style={{ width: 42, height: 42, borderRadius: "50%", objectFit: "cover", flexShrink: 0, border: "1.5px solid rgba(242, 139, 171, 0.45)" }} />
            ) : (
              <span className="ui-avatar" style={{ width: 42, height: 42, fontSize: 17, flexShrink: 0, border: "1.5px solid rgba(242, 139, 171, 0.45)" }}>{character.name.slice(0, 1)}</span>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 650, color: "var(--c-text-title)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {mode === "host" ? character.name : "你"} · {title}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", fontSize: 12, color: "var(--c-text)", marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Eye size={13} strokeWidth={1.5} /> {viewerCount} 人在看</span>
                <span>{formatDuration(durationSec)}</span>
                {guestChar ? <span>嘉宾：{guestChar.name}</span> : null}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Heart size={12} strokeWidth={1.6} color="#df7f9c" fill="rgba(237, 147, 173, 0.28)" /> 好感 {getAffection(character.id)}</span>
              </div>
            </div>
            <button
              type="button"
              className={following ? "ui-btn ui-btn-outline" : "ui-btn"}
              style={following ? { padding: "8px 13px", flexShrink: 0 } : { padding: "8px 14px", flexShrink: 0, border: "none", borderRadius: 999, background: "#f28bab", color: "#fff", fontWeight: 650, boxShadow: "0 4px 14px rgba(242, 139, 171, 0.24)" }}
              onClick={toggleFollow}
            >
              {following ? <><UserCheck size={14} /> 已关注</> : <><UserPlus size={14} /> 关注</>}
            </button>
          </div>

          <div style={{ position: "relative", height: 238, flexShrink: 0, overflow: "hidden", containerType: "inline-size", background: "linear-gradient(135deg, #fff7f8 0%, #fdeef4 48%, #eaf3fb 100%)", borderBottom: "0.5px solid var(--c-panel-border)" }}>
            <img
              src={LIVESTREAM_MASCOT_IMAGE}
              alt="小团子主播"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 58%" }}
            />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(255,255,255,0.08), transparent 34%, transparent 72%, rgba(255,248,250,0.28))", pointerEvents: "none" }} />
            <span style={{ position: "absolute", left: 12, top: 11, zIndex: 4, display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 8px", borderRadius: 999, background: "rgba(255,255,255,0.82)", fontSize: 11, fontWeight: 700, letterSpacing: 0.5, color: "#df6f96", backdropFilter: "blur(6px)" }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#f28bab" }} /> LIVE
            </span>
            <span style={{ position: "absolute", right: 12, top: 11, zIndex: 4, display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 999, background: "rgba(255,255,255,0.78)", fontSize: 12, color: "#6d6268", backdropFilter: "blur(6px)", fontVariantNumeric: "tabular-nums" }}>
              <Eye size={14} strokeWidth={1.5} /> {viewerCount}
            </span>
            {danmaku.filter(item => !item.isSystem).slice(-12).map((item, index) => (
              <span key={item.id} className="dili-flying-danmaku" style={flyingDanmakuStyle(item, index)}>{item.text}</span>
            ))}
            <span style={{ position: "absolute", left: 12, bottom: 11, zIndex: 4, padding: "4px 9px", borderRadius: 999, background: "rgba(255,255,255,0.78)", color: "#75656d", fontSize: 12, backdropFilter: "blur(6px)" }}>
              {mode === "host" ? `${character.name} · 小团子直播中` : `你 · ${character.name}当嘉宾`}
            </span>
            {giftBanner ? (
              <div style={{ position: "absolute", left: "50%", bottom: 42, zIndex: 5, transform: "translateX(-50%)", maxWidth: "86%", padding: "7px 13px", border: "0.5px solid rgba(242, 139, 171, 0.35)", borderRadius: 999, background: "rgba(255,255,255,0.9)", boxShadow: "0 6px 20px rgba(190, 130, 150, 0.16)", fontSize: 13, fontWeight: 600, color: "#8a5b6d", textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", backdropFilter: "blur(8px)" }}>
                {giftBanner}
              </div>
            ) : null}
          </div>

          {!bound ? (
            <div style={{ padding: "8px 16px 0", fontSize: 12, lineHeight: 1.6, color: "var(--c-text)", flexShrink: 0 }}>
              还没绑定 API，去 设置 → 绑定管理 → 直播间 绑定。没绑定时，{character.name}会用写好的回复和弹幕互动。
            </div>
          ) : null}
          {scPinned && scRemaining > 0 ? (
            <div style={{ margin: "10px 16px 0", padding: "10px 14px", borderRadius: "var(--ui-radius-card)", background: "color-mix(in srgb, var(--c-warning) 12%, var(--c-panel))", fontSize: 13, lineHeight: 1.6, color: "var(--c-text-title)", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: "var(--c-warning)" }}>
                <Star size={13} fill="currentColor" /> SC 醒目留言 · {scRemaining}秒
              </div>
              <div>{scPinned.senderName}：{scPinned.text}</div>
            </div>
          ) : null}
          <div ref={scrollRef} style={{ flex: 1, overflowY: "auto", minHeight: 0, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
            {danmaku.map(item => item.isSystem ? (
              <div key={item.id} style={{ alignSelf: "center", fontSize: 12, color: "var(--c-text)", textAlign: "center", lineHeight: 1.6 }}>{item.text}</div>
            ) : (
              <div key={item.id} style={{ fontSize: 13, lineHeight: 1.6, color: "var(--c-text-title)", wordBreak: "break-word" }}>
                <span style={{ fontWeight: 600, marginRight: 6, color: danmakuNameColor(item, character.name) }}>{item.name}</span>
                {item.text}
              </div>
            ))}
          </div>

          <div style={{ flexShrink: 0, padding: "9px 12px 7px", background: "rgba(255, 252, 250, 0.98)", borderTop: "0.5px solid var(--c-panel-border)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "0 4px 7px", fontSize: 12, fontWeight: 650, color: "#8a6a76" }}>
              <Gift size={14} strokeWidth={1.6} color="#df7f9c" /> 送礼物
              <span style={{ marginLeft: "auto", fontWeight: 400, color: "var(--c-text)" }}>点一下就送出</span>
            </div>
            <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "1px 2px 3px", scrollbarWidth: "none" }}>
              {LIVE_GIFTS.map(gift => (
                <button
                  key={gift.id}
                  type="button"
                  onClick={() => sendGift(gift.id)}
                  style={{ flex: "0 0 54px", display: "flex", flexDirection: "column", alignItems: "center", gap: 1, padding: "7px 2px 6px", border: "0.5px solid rgba(232, 196, 208, 0.72)", borderRadius: 14, background: "linear-gradient(180deg, #fff, #fff8fa)", color: "var(--c-text-title)", cursor: "pointer" }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1.15 }}>{gift.icon}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, lineHeight: 1.25 }}>{gift.name}</span>
                  <span style={{ fontSize: 10.5, color: "var(--c-text)", lineHeight: 1.25, fontVariantNumeric: "tabular-nums" }}>{gift.price} 金币</span>
                </button>
              ))}
            </div>
          </div>
          {panel === "captain" ? (
            <div style={{ flexShrink: 0, padding: "12px 16px", background: "var(--c-panel)", borderTop: "0.5px solid var(--c-panel-border)", display: "flex", flexDirection: "column", gap: 10, maxHeight: "45%", overflowY: "auto" }}>
              {CAPTAIN_TIERS.map(tier => (
                <div key={tier.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span className="menu-icon" style={{ color: tier.color }}><Crown size={20} strokeWidth={1.5} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c-text-title)" }}>{tier.name}</div>
                    <div style={{ fontSize: 12, color: "var(--c-text)", marginTop: 2 }}>专属弹幕颜色 · 进场横幅 · 专属表情包 · {tier.days} 天</div>
                  </div>
                  <button type="button" className="ui-btn ui-btn-primary" style={{ padding: "8px 14px", flexShrink: 0 }} onClick={() => openCaptain(tier.id)}>
                    {tier.price} 金币开通
                  </button>
                </div>
              ))}
              {captains.length > 0 ? (
                <div style={{ fontSize: 12, color: "var(--c-text)", lineHeight: 1.7 }}>
                  舰长列表：{captains.map(c => `${c.name}（${CAPTAIN_TIERS.find(t => t.id === c.tier)?.name ?? c.tier}，剩 ${captainDaysLeft(c)} 天）`).join("、")}
                </div>
              ) : null}
              {myCaptain ? <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--c-text-title)" }}>你已开通{CAPTAIN_TIERS.find(t => t.id === myCaptain.tier)?.name}，剩余 {captainDaysLeft(myCaptain)} 天。</div> : null}
            </div>
          ) : null}
          {panel === "sc" ? (
            <div style={{ flexShrink: 0, padding: "12px 16px", background: "var(--c-panel)", borderTop: "0.5px solid var(--c-panel-border)", display: "flex", flexDirection: "column", gap: 8 }}>
              <input className="ui-input" value={scText} onChange={e => setScText(e.target.value)} placeholder="写一句醒目留言…" />
              {SC_TIERS.map(tier => (
                <button key={tier.id} type="button" className="ui-btn ui-btn-outline" style={{ justifyContent: "flex-start" }} onClick={() => sendSc(tier.id)}>
                  <Star size={15} strokeWidth={1.5} /> {tier.label}
                </button>
              ))}
            </div>
          ) : null}

          <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 4, padding: "8px 12px 0", background: "var(--c-panel)" }}>
            <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "8px 10px" }} onClick={() => setLikes(l => l + 1)}>
              <Heart size={16} strokeWidth={1.5} color="#df7f9c" fill={likes > 0 ? "rgba(237, 147, 173, 0.35)" : "none"} /> {likes}
            </button>
            <button type="button" className={panel === "captain" ? "ui-btn ui-btn-soft-action" : "ui-btn ui-btn-ghost"} style={{ padding: "8px 10px" }} onClick={() => setPanel(panel === "captain" ? null : "captain")}>
              <Crown size={16} strokeWidth={1.5} color="#c9a45c" /> 舰长
            </button>
            <button type="button" className={panel === "sc" ? "ui-btn ui-btn-soft-action" : "ui-btn ui-btn-ghost"} style={{ padding: "8px 10px" }} onClick={() => setPanel(panel === "sc" ? null : "sc")}>
              <Star size={16} strokeWidth={1.5} color="#a58ac7" /> SC
            </button>
            <button type="button" className="ui-btn ui-btn-outline" style={{ marginLeft: "auto", padding: "8px 16px" }} onClick={endLive}>下播</button>
          </div>
          <div style={{ flexShrink: 0, padding: "8px 16px calc(12px + env(safe-area-inset-bottom, 0px))", display: "flex", gap: 8, alignItems: "center", background: "var(--c-panel)" }}>
            <input
              className="ui-input"
              style={{ flex: 1, borderRadius: 999 }}
              value={danmakuInput}
              onChange={e => setDanmakuInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") sendDanmaku(); }}
              placeholder="发一条弹幕…"
            />
            <button type="button" className="ui-btn ui-btn-primary" style={{ padding: "10px 16px" }} disabled={!danmakuInput.trim()} onClick={sendDanmaku}>
              <Send size={15} /> 发送
            </button>
          </div>
        </div>
      ) : (
        <div className="page-menu" style={{ gap: 16, paddingBottom: 24 }}>
          {notice ? <div className="g-card" style={{ padding: "10px 14px", fontSize: 12.5, color: "var(--c-text-title)" }}>{notice}</div> : null}

          {view === "home" ? (
            <>
              <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6, padding: "0 4px" }}>
                角色开播你来看，或者你开播、角色来当嘉宾。弹幕、礼物、舰长、SC、关注都有。
              </div>

              <div>
                <p className="card-section-label" style={{ margin: "0 4px 8px" }}>角色开播 · 你看</p>
                {characters.length === 0 ? (
                  <div className="ui-empty"><p>还没有角色，先去“角色”页创建一个角色吧。</p></div>
                ) : (
                  <div className="menu-group">
                    {characters.map(char => characterRow(char, selectedId === char.id, `好感 ${getAffection(char.id)}`, () => setSelectedId(char.id)))}
                  </div>
                )}
                <input className="ui-input" style={{ marginTop: 12 }} value={title} onChange={e => setTitle(e.target.value)} placeholder="直播间标题（可不填）" />
                <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: 12 }} disabled={!selectedId} onClick={() => { const char = characters.find(c => c.id === selectedId); if (char) startLive("host", char, title); }}>
                  开播
                </button>
              </div>

              <div>
                <p className="card-section-label" style={{ margin: "0 4px 8px" }}>我开播 · 角色当嘉宾</p>
                {characters.length === 0 ? (
                  <div className="ui-empty"><p>还没有角色，先去“角色”页创建一个角色吧。</p></div>
                ) : (
                  <div className="menu-group">
                    {characters.map(char => characterRow(char, guestId === char.id, "嘉宾", () => setGuestId(char.id)))}
                  </div>
                )}
                <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: 12 }} disabled={!guestId} onClick={() => { const char = characters.find(c => c.id === guestId); if (char) startLive("guest", char, title || "我的直播间"); }}>
                  我要开播
                </button>
              </div>

              {follows.length > 0 ? (
                <div>
                  <p className="card-section-label" style={{ margin: "0 4px 8px" }}>我的关注</p>
                  <div className="menu-group">
                    {follows.map(follow => (
                      <div key={follow.characterId} className="menu-item" style={{ cursor: "default" }}>
                        <span className="menu-label-group"><span className="menu-label">{follow.characterName}</span></span>
                        <button type="button" className="ui-btn ui-btn-ghost" style={{ padding: "6px 8px", fontSize: 12 }} onClick={() => { const char = characters.find(c => c.id === follow.characterId); if (char) { setSelectedId(char.id); startLive("host", char, `${char.name}的直播间`); } }}>
                          进直播间
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {history.length > 0 ? (
                <div>
                  <p className="card-section-label" style={{ margin: "0 4px 8px" }}>直播记录</p>
                  <div className="menu-group">
                    {history.map(entry => (
                      <div key={entry.id} className="menu-item" style={{ cursor: "default" }}>
                        <span className="menu-label-group">
                          <span className="menu-label">{entry.mode === "guest" ? "我开播" : `${entry.characterName}开播`}</span>
                          <span className="menu-desc">{entry.title}</span>
                        </span>
                        <span className="menu-right" style={{ fontSize: 12 }}>+{entry.affectionDelta} 好感</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {view === "settle" && settle ? (
            <>
              <div className="g-card" style={{ alignItems: "center", textAlign: "center", padding: "24px 16px" }}>
                <div style={{ fontSize: 17, fontWeight: 600, color: "var(--c-text-title)" }}>下播啦</div>
                <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6 }}>
                  {settle.mode === "guest" ? "我开播" : `${settle.characterName}开播`} · {settle.title}
                </div>
              </div>
              <div className="menu-group">
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">直播时长</span></span><span className="menu-right">{formatDuration(settle.durationSec)}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">弹幕条数</span></span><span className="menu-right">{settle.danmakuCount}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">点赞数</span></span><span className="menu-right">{settle.likeCount}</span></div>
                <div className="menu-item" style={{ cursor: "default" }}><span className="menu-label-group"><span className="menu-label">观众送礼收入</span></span><span className="menu-right">{settle.coinsEarned} 金币</span></div>
                <div className="menu-item" style={{ cursor: "default" }}>
                  <span className="menu-label-group"><span className="menu-label" style={{ fontWeight: 600 }}>好感变化</span></span>
                  <span className="menu-right" style={{ fontWeight: 600, color: "var(--c-text-title)" }}>+{settle.affectionDelta}</span>
                </div>
              </div>
              {settle.giftsReceived.length > 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--c-text)", lineHeight: 1.6, padding: "0 4px" }}>
                  观众送礼：{settle.giftsReceived.map(g => `${getLiveGift(g.giftId)?.name ?? g.giftId}×${g.count}`).join("、")}
                </div>
              ) : null}
              <button type="button" className="ui-btn ui-btn-primary" style={{ width: "100%" }} onClick={() => { setCharacters(loadCharacters()); setFollows(loadLiveFollows()); setHistory(loadLivestreamHistory().slice(0, 8)); setView("home"); }}>返回</button>
            </>
          ) : null}
        </div>
      )}
    </PageShell>
  );
}

export default LivestreamApp;
