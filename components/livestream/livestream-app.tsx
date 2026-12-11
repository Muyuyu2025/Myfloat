// components/livestream/livestream-app.tsx
// 嘀哩嘀哩直播间：布局参照 B 站直播间（直播画面区 + 弹幕区 + 礼物栏 + 关注 + 在线人数），
// 图标和图片全部用原创小团子形象，不用 B 站的图和 logo。
// 两种模式：A 角色开播、你看；B 你开播、角色当嘉宾。弹幕、礼物、舰长、SC、关注全都有。
// 视觉：与小团子吉祥物同一套粉白粉彩设计语言（styles/cute-apps.css）。
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Coins, Crown, Eye, Gift, Heart, Send, Star, UserPlus, UserCheck } from "lucide-react";
import { LIVESTREAM_ICON } from "@/lib/cute-icon-images";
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
    <div className="ca-app ca-app--live">
      <header className="ca-header">
        <button type="button" aria-label="返回" className="ca-back" onClick={() => (view === "home" ? onClose() : view === "live" ? endLive() : setView("home"))}>
          <ChevronLeft size={21} strokeWidth={2.6} />
        </button>
        <img src={LIVESTREAM_ICON} alt="小团子" className="ca-header-mascot" draggable={false} />
        <div className="ca-header-title">
          <strong>嘀哩嘀哩</strong>
          <div className="ca-header-sub">{view === "live" ? title : "直播间"}</div>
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
            <span className="ca-sparkle" style={{ bottom: 16, left: "46%", fontSize: 12, animationDelay: "0.9s" }}>♥</span>
            <div className="ca-hero-row">
              <img src={LIVESTREAM_ICON} alt="小团子" className="ca-hero-mascot" draggable={false} />
              <div style={{ minWidth: 0 }}>
                <div className="ca-hero-title">欢迎来到嘀哩嘀哩直播间</div>
                <div className="ca-hero-text">角色开播你来看，或者你开播、角色来当嘉宾，都可以。</div>
              </div>
            </div>
          </div>

          <div className="ca-mode-card">
            <div className="ca-mode-title"><span className="ca-mode-badge">🎙️</span> 角色开播 · 你看</div>
            <div className="ca-char-picker">
              {characters.map(char => (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => setSelectedId(char.id)}
                  className={`ca-char-pick${selectedId === char.id ? " ca-char-pick--selected" : ""}`}
                >
                  {char.avatar ? (
                    <img src={char.avatar} alt={char.name} className="ca-avatar" style={{ width: 46, height: 46 }} />
                  ) : (
                    <span className="ca-avatar-fallback" style={{ width: 46, height: 46, fontSize: 19 }}>{char.name.slice(0, 1)}</span>
                  )}
                  <span className="ca-char-pick-name">{char.name}</span>
                  <span className="ca-char-pick-affection"><Heart size={11} fill="currentColor" /> {getAffection(char.id)}</span>
                </button>
              ))}
            </div>
            <input
              className="ca-input"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="直播间标题（默认：{名字}的直播间）"
              style={{ marginBottom: 10 }}
            />
            <button
              type="button"
              disabled={!selectedId}
              onClick={() => { const char = characters.find(c => c.id === selectedId); if (char) startLive("host", char, title); }}
              className={`ca-btn ca-btn--block ${selectedId ? "ca-btn--primary" : "ca-btn--disabled"}`}
            >
              开播
            </button>
          </div>

          <div className="ca-mode-card" style={{ animationDelay: "70ms" }}>
            <div className="ca-mode-title"><span className="ca-mode-badge">📹</span> 我开播 · 角色当嘉宾</div>
            <div className="ca-char-picker">
              {characters.map(char => (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => setGuestId(char.id)}
                  className={`ca-char-pick${guestId === char.id ? " ca-char-pick--selected" : ""}`}
                >
                  {char.avatar ? (
                    <img src={char.avatar} alt={char.name} className="ca-avatar" style={{ width: 46, height: 46 }} />
                  ) : (
                    <span className="ca-avatar-fallback" style={{ width: 46, height: 46, fontSize: 19 }}>{char.name.slice(0, 1)}</span>
                  )}
                  <span className="ca-char-pick-name">{char.name}</span>
                  <span className="ca-char-pick-affection">当嘉宾</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!guestId}
              onClick={() => { const char = characters.find(c => c.id === guestId); if (char) startLive("guest", char, title || "我的直播间"); }}
              className={`ca-btn ca-btn--block ${guestId ? "ca-btn--primary" : "ca-btn--disabled"}`}
            >
              我要开播
            </button>
          </div>

          {follows.length > 0 ? (
            <div className="ca-card">
              <h3 className="ca-section-title">我的关注</h3>
              {follows.map(follow => (
                <div key={follow.characterId} className="ca-history-row">
                  <span className="ca-history-main">{follow.characterName}</span>
                  <button
                    type="button"
                    className="ca-chip"
                    style={{ padding: "5px 13px", fontSize: 12.5, color: "#d6336c", fontWeight: 700 }}
                    onClick={() => { const char = characters.find(c => c.id === follow.characterId); if (char) { setSelectedId(char.id); startLive("host", char, `${char.name}的直播间`); } }}
                  >
                    进直播间
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {history.length > 0 ? (
            <div className="ca-card">
              <h3 className="ca-section-title">直播记录</h3>
              {history.map(entry => (
                <div key={entry.id} className="ca-history-row">
                  <span className="ca-history-main">{entry.mode === "guest" ? "我开播" : `${entry.characterName}开播`} · {entry.title}</span>
                  <span className="ca-history-side">+{entry.affectionDelta} 好感</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "live" && character ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, position: "relative" }}>
          <div style={{ position: "relative", flexShrink: 0 }}>
            <TuanziScene label={mode === "host" ? `${character.name}的直播画面` : "你的直播画面"} />
            <span className="ca-stage-pill" style={{ left: 12 }}>
              <span className="ca-live-badge"><span className="ca-live-dot" />LIVE</span>
            </span>
            <span className="ca-stage-pill" style={{ right: 12 }}>
              <Eye size={13} /> {viewerCount} 人在看
            </span>
          </div>
          <div className="ca-live-info">
            {character.avatar ? (
              <img src={character.avatar} alt={character.name} className="ca-avatar" style={{ width: 42, height: 42 }} />
            ) : (
              <TuanziIcon style={{ width: 42, height: 42, borderRadius: 14, border: "2px solid #fff", boxShadow: "0 5px 14px rgba(110,168,220,.3)" }} />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="ca-live-title">
                {mode === "host" ? character.name : "你"} · {title}
              </div>
              <div className="ca-live-stats">
                <span>{formatDuration(durationSec)}</span>
                {guestChar ? <span>嘉宾：{guestChar.name}</span> : null}
                <span><Heart size={11} color="#ef8fb3" fill="#ef8fb3" /> 好感 {getAffection(character.id)}</span>
              </div>
            </div>
            <button type="button" onClick={toggleFollow} className={`ca-follow-btn ${following ? "ca-follow-btn--on" : "ca-follow-btn--off"}`}>
              {following ? <><UserCheck size={14} /> 已关注</> : <><UserPlus size={14} /> 关注</>}
            </button>
          </div>
          {!bound ? (
            <div className="ca-bind-tip">
              还没绑定 API，去 设置 → 绑定管理 → 直播间 绑定。没绑定时，{character.name}会用写好的回复和弹幕互动。
            </div>
          ) : null}
          {scPinned && scRemaining > 0 ? (
            <div className="ca-sc-pinned">
              <div className="ca-sc-pinned-head"><Star size={14} fill="currentColor" /> SC 醒目留言 · {scRemaining}秒</div>
              <div>{scPinned.senderName}：{scPinned.text}</div>
            </div>
          ) : null}
          {giftBanner ? (
            <div className="ca-gift-banner" key={giftBanner}>
              <span className="ca-burst" style={{ left: "12%", top: 2, ["--bx" as string]: "-16px", ["--by" as string]: "-24px" }}>✦</span>
              <span className="ca-burst" style={{ left: "30%", top: 0, ["--bx" as string]: "-6px", ["--by" as string]: "-32px", animationDelay: "0.08s" }}>♥</span>
              <span className="ca-burst" style={{ right: "28%", top: 0, ["--bx" as string]: "8px", ["--by" as string]: "-30px", animationDelay: "0.05s" }}>✦</span>
              <span className="ca-burst" style={{ right: "10%", top: 2, ["--bx" as string]: "18px", ["--by" as string]: "-22px", animationDelay: "0.12s" }}>⭐</span>
              <span>🎉 {giftBanner}</span>
            </div>
          ) : null}
          <div ref={scrollRef} className="ca-danmaku">
            {danmaku.map(item => item.isSystem ? (
              <div key={item.id} className="ca-dm-system">{item.text}</div>
            ) : (
              <div key={item.id} className="ca-dm">
                <span className="ca-dm-bubble">
                  <span className={`ca-dm-name ${item.isMe ? "ca-dm-name--me" : item.isGuest ? "ca-dm-name--guest" : item.name === character.name ? "ca-dm-name--host" : "ca-dm-name--audience"}`}>{item.name}</span>
                  {item.text}
                </span>
              </div>
            ))}
          </div>
          <div className="ca-action-bar">
            <button type="button" className="ca-action-btn" onClick={() => setLikes(l => l + 1)}>
              <span key={likes} className="ca-like-heart">
                <Heart size={16} color="#ef8fb3" fill={likes > 0 ? "#ef8fb3" : "none"} />
              </span>
              {likes}
            </button>
            <button type="button" className={`ca-action-btn${panel === "gift" ? " ca-action-btn--active-pink" : ""}`} onClick={() => setPanel(panel === "gift" ? null : "gift")}>
              <Gift size={16} color="#d6336c" /> 礼物
            </button>
            <button type="button" className={`ca-action-btn${panel === "captain" ? " ca-action-btn--active-violet" : ""}`} onClick={() => setPanel(panel === "captain" ? null : "captain")}>
              <Crown size={16} color="#9333ea" /> 舰长
            </button>
            <button type="button" className={`ca-action-btn${panel === "sc" ? " ca-action-btn--active-gold" : ""}`} onClick={() => setPanel(panel === "sc" ? null : "sc")}>
              <Star size={16} color="#d97706" /> SC
            </button>
            <button type="button" className="ca-btn ca-btn--dark ca-btn--sm" style={{ marginLeft: "auto" }} onClick={endLive}>下播</button>
          </div>
          {panel === "gift" ? (
            <div className="ca-panel">
              <div className="ca-gift-grid">
                {LIVE_GIFTS.map(gift => (
                  <button key={gift.id} type="button" className="ca-gift-cell" onClick={() => sendGift(gift.id)}>
                    <span className="ca-gift-emoji">{gift.icon}</span>
                    <div className="ca-gift-name">{gift.name}</div>
                    <div className="ca-gift-price">🪙{gift.price}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {panel === "captain" ? (
            <div className="ca-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {CAPTAIN_TIERS.map(tier => (
                <div key={tier.id} className="ca-captain-card" style={{ borderColor: `${tier.color}66`, background: `linear-gradient(135deg, #fff, ${tier.color}14)` }}>
                  <span className="ca-captain-badge" style={{ background: `linear-gradient(135deg, ${tier.color}cc, ${tier.color})` }}>
                    <Crown size={21} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="ca-captain-name" style={{ color: tier.color }}>{tier.name}</div>
                    <div className="ca-captain-perks">专属弹幕颜色 · 进场横幅 · 专属表情包 · {tier.days} 天</div>
                  </div>
                  <button type="button" className="ca-captain-open" style={{ background: `linear-gradient(135deg, ${tier.color}cc, ${tier.color})` }} onClick={() => openCaptain(tier.id)}>
                    🪙{tier.price} 开通
                  </button>
                </div>
              ))}
              {captains.length > 0 ? (
                <div style={{ fontSize: 12, color: "#8aa3b8", lineHeight: 1.7 }}>
                  舰长列表：{captains.map(c => `${c.name}（${CAPTAIN_TIERS.find(t => t.id === c.tier)?.name ?? c.tier}，剩 ${captainDaysLeft(c)} 天）`).join("、")}
                </div>
              ) : null}
              {myCaptain ? <div style={{ fontSize: 12.5, fontWeight: 700, color: "#9333ea" }}>你已开通{CAPTAIN_TIERS.find(t => t.id === myCaptain.tier)?.name}，剩余 {captainDaysLeft(myCaptain)} 天。</div> : null}
            </div>
          ) : null}
          {panel === "sc" ? (
            <div className="ca-panel" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <input className="ca-input" value={scText} onChange={e => setScText(e.target.value)} placeholder="写一句醒目留言…" />
              {SC_TIERS.map(tier => (
                <button key={tier.id} type="button" className="ca-sc-option" onClick={() => sendSc(tier.id)}>
                  <Star size={15} color="#d97706" fill="#fbbf24" /> {tier.label}
                </button>
              ))}
            </div>
          ) : null}
          <div className="ca-composer">
            <input
              className="ca-input ca-input--pill"
              value={danmakuInput}
              onChange={e => setDanmakuInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") sendDanmaku(); }}
              placeholder="发一条弹幕…"
            />
            <button type="button" className="ca-send-btn" disabled={!danmakuInput.trim()} onClick={sendDanmaku}>
              <Send size={15} /> 发送
            </button>
          </div>
        </div>
      ) : null}

      {view === "settle" && settle ? (
        <div className="ca-scroll">
          <div className="ca-settle-hero">
            <img src={LIVESTREAM_ICON} alt="小团子" className="ca-hero-mascot" style={{ width: 76, height: 76, margin: "0 auto 10px", display: "block", position: "relative" }} draggable={false} />
            <div className="ca-settle-title">下播啦</div>
            <div className="ca-settle-sub">{settle.mode === "guest" ? "我开播" : `${settle.characterName}开播`} · {settle.title}</div>
          </div>
          <div className="ca-stat-grid">
            <div className="ca-stat">
              <div className="ca-stat-value">{formatDuration(settle.durationSec)}</div>
              <div className="ca-stat-label">直播时长</div>
            </div>
            <div className="ca-stat">
              <div className="ca-stat-value">{settle.danmakuCount}</div>
              <div className="ca-stat-label">弹幕条数</div>
            </div>
            <div className="ca-stat">
              <div className="ca-stat-value">{settle.likeCount}</div>
              <div className="ca-stat-label">点赞数</div>
            </div>
            <div className="ca-stat">
              <div className="ca-stat-value" style={{ color: "#9a6a00" }}>🪙{settle.coinsEarned}</div>
              <div className="ca-stat-label">观众送礼收入</div>
            </div>
          </div>
          <div className="ca-card" style={{ padding: "6px 16px" }}>
            <div className="ca-row ca-row--total" style={{ borderTop: "none", marginTop: 0, padding: "10px 0" }}>
              <span>好感变化</span><span>+{settle.affectionDelta}</span>
            </div>
          </div>
          {settle.giftsReceived.length > 0 ? (
            <div className="ca-empty" style={{ padding: "14px 16px", fontSize: 12.5 }}>
              观众送礼：{settle.giftsReceived.map(g => `${getLiveGift(g.giftId)?.name ?? g.giftId}×${g.count}`).join("、")}
            </div>
          ) : null}
          <button type="button" className="ca-btn ca-btn--primary ca-btn--block" onClick={() => { setCharacters(loadCharacters()); setFollows(loadLiveFollows()); setHistory(loadLivestreamHistory().slice(0, 8)); setView("home"); }}>返回</button>
        </div>
      ) : null}
    </div>
  );
}

export default LivestreamApp;
