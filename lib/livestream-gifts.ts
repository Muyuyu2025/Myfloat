// lib/livestream-gifts.ts
// 直播间数据（全部写死）：礼物、舰长档位、SC 醒目留言档位、模拟观众、弹幕库、内置回复。
export type LiveGift = { id: string; name: string; price: number; icon: string };
export type CaptainTier = { id: string; name: string; price: number; days: number; color: string };
export type ScTier = { id: string; price: number; seconds: number; label: string };

export const LIVE_GIFTS: LiveGift[] = [
  { id: "rose", name: "玫瑰", price: 10, icon: "🌹" },
  { id: "milk_tea", name: "奶茶", price: 30, icon: "🧋" },
  { id: "star_lamp", name: "星星灯", price: 50, icon: "⭐" },
  { id: "sports_car", name: "跑车", price: 288, icon: "🏎️" },
  { id: "castle", name: "城堡", price: 520, icon: "🏰" },
  { id: "starry_sky", name: "星空", price: 888, icon: "🌌" },
];

export const CAPTAIN_TIERS: CaptainTier[] = [
  { id: "captain", name: "舰长", price: 198, days: 30, color: "#3b82f6" },
  { id: "admiral", name: "提督", price: 998, days: 30, color: "#9333ea" },
  { id: "governor", name: "总督", price: 2988, days: 30, color: "#d97706" },
];

export const SC_TIERS: ScTier[] = [
  { id: "sc30", price: 30, seconds: 30, label: "30金币 · 置顶30秒" },
  { id: "sc50", price: 50, seconds: 60, label: "50金币 · 置顶1分钟" },
  { id: "sc100", price: 100, seconds: 180, label: "100金币 · 置顶3分钟" },
  { id: "sc288", price: 288, seconds: 300, label: "288金币 · 置顶5分钟" },
];

/** 模拟观众昵称池（12 个固定名字）。 */
export const SIM_AUDIENCE_NAMES: string[] = [
  "阿柠", "小北", "夜猫子", "奶茶控", "追星少女", "老陈",
  "月亮不睡", "干饭人", "云养猫", "熬夜冠军", "桃子汽水", "路过蜻蜓",
];

const DANMAKU_PRAISE: string[] = [
  "主播今天好好看！",
  "主播的声音好好听！",
  "啊啊啊主播看我！",
  "今天的直播也太治愈了吧",
  "主播笑起来好甜",
  "这就是心动的感觉吗",
  "主播今天的衣服好好看",
  "守护全世界最好的主播！",
  "一进来就被迷住了",
  "主播多播一会儿吧呜呜",
  "今天也是爱主播的一天",
  "主播的眼睛里有星星！",
];

const DANMAKU_QUESTION: string[] = [
  "主播平时喜欢吃什么？",
  "主播今天做了什么呀？",
  "主播喜欢猫还是喜欢狗？",
  "主播下次什么时候开播？",
  "主播会唱歌吗？想听！",
  "主播最喜欢哪个季节？",
  "主播平时几点睡觉呀？",
  "主播可以讲个笑话吗？",
  "主播喜欢旅行吗？想去哪？",
  "主播最拿手的菜是什么？",
];

const DANMAKU_CHEER: string[] = [
  "在一起在一起！",
  "前方高甜预警！",
  "哈哈哈哈哈笑死我了",
  "弹幕护体！",
  "这波啊，这波是心动",
  "全体起立！",
  "awsl",
  "主播和观众锁死！",
];

export const DANMAKU_LINES: { kind: "praise" | "question" | "cheer"; text: string }[] = [
  ...DANMAKU_PRAISE.map(text => ({ kind: "praise" as const, text })),
  ...DANMAKU_QUESTION.map(text => ({ kind: "question" as const, text })),
  ...DANMAKU_CHEER.map(text => ({ kind: "cheer" as const, text })),
];

/** 无 API 绑定时角色回弹幕的内置回复（20 句，会拼接角色 persona）。 */
export const LIVE_FALLBACK_REPLIES: string[] = [
  "谢谢你！看到你的弹幕啦～",
  "哈哈，这个问题问得好！",
  "嗯嗯，我也这么觉得！",
  "哇，谢谢你的喜欢！",
  "这个问题嘛……让我想想哦。",
  "你来啦！今天也一起玩吧～",
  "弹幕刷得好快，眼睛都看不过来啦！",
  "谢谢夸奖，我会继续努力的！",
  "好呀好呀，下次就按你说的来！",
  "你问的这个，我还真没想过呢。",
  "嘿嘿，被你发现了。",
  "今天的直播开心吗？我很开心！",
  "这条弹幕我记住了！",
  "你们都是最可爱的观众～",
  "别走开哦，精彩的还在后面！",
  "这个问题留给你们猜，猜对有奖！",
  "收到收到，马上安排！",
  "你也是，今晚也要开开心心的！",
  "谢谢大家的陪伴，爱你们！",
  "再陪我聊一会儿嘛～",
];

export function getLiveGift(giftId: string): LiveGift | undefined {
  return LIVE_GIFTS.find(gift => gift.id === giftId);
}

export function getCaptainTier(tierId: string): CaptainTier | undefined {
  return CAPTAIN_TIERS.find(tier => tier.id === tierId);
}

export function getScTier(scId: string): ScTier | undefined {
  return SC_TIERS.find(tier => tier.id === scId);
}
