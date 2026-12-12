// lib/date-events.ts
// 约会剧情事件库（全部写死）。每次约会随机触发 2 个事件。
// 每个事件 3 个选项：1 个选对 +2 好感，2 个选错 +0 好感且角色进入难过状态（持续到本次约会结束）。
export type DateEventOption = {
  label: string;
  result: string;
  affection: number;
  sad: boolean;
};

export type DateEvent = {
  id: string;
  title: string;
  description: string;
  /** 适用的地点 id，"any" 表示所有地点都可触发。 */
  spots: string[];
  options: [DateEventOption, DateEventOption, DateEventOption];
};

export const DATE_EVENTS: DateEvent[] = [
  {
    id: "stranger-flirt",
    title: "有人搭讪",
    description: "一个陌生人走过来，笑着跟你的约会对象搭话，还想加微信。",
    spots: ["any"],
    options: [
      {
        label: "牵起 TA 的手，笑着说“不好意思，TA 是我的”",
        result: "TA 的手在你掌心里轻轻回握了一下，耳朵红红的，眼睛却亮亮的。",
        affection: 2,
        sad: false,
      },
      {
        label: "让 TA 自己应付，你站在一边看手机",
        result: "TA 应付完回来，笑容淡了一点，低头搅着杯子不说话了。",
        affection: 0,
        sad: true,
      },
      {
        label: "装作没看见，低头玩手机",
        result: "TA 自己打发走了那个人，再看你时眼神里有一点点失落。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "sudden-rain",
    title: "突然下雨",
    description: "天说变就变，雨点忽然落下来，你们两个都没带伞。",
    spots: ["any"],
    options: [
      {
        label: "把外套脱下来，举在 TA 头顶挡雨",
        result: "TA 抬头看你，雨水顺着你的发梢往下滴，TA 却笑得特别开心。",
        affection: 2,
        sad: false,
      },
      {
        label: "提议各回各家，改天再约",
        result: "TA 点点头说好，可转身的时候脚步慢吞吞的，明显舍不得走。",
        affection: 0,
        sad: true,
      },
      {
        label: "站在原地等雨停，两个人一起淋湿",
        result: "雨越下越大，TA 抱着胳膊发抖，小声说“其实有点冷”。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "long-queue",
    title: "排队买吃的",
    description: "前面排了好长好长的队，TA 想吃的那家小吃，至少要等二十分钟。",
    spots: ["festival", "christmas"],
    options: [
      {
        label: "让 TA 去旁边坐着，你一个人排队",
        result: "TA 坐在长椅上看着你排队的背影，捧着脸笑得像个小孩子。",
        affection: 2,
        sad: false,
      },
      {
        label: "说“要不别买了”，直接去下一家",
        result: "TA 哦了一声，跟在你后面，时不时回头看一眼那家摊子。",
        affection: 0,
        sad: true,
      },
      {
        label: "抱怨队伍太长，催 TA 快点决定买不买",
        result: "TA 抿了抿嘴，说“那算了吧”，声音比刚才小了很多。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "meet-ex",
    title: "偶遇前任",
    description: "迎面走来的人好眼熟——是你的前任，对方笑着跟你打招呼。",
    spots: ["any"],
    options: [
      {
        label: "大方介绍：“这是我的约会对象”",
        result: "TA 愣了一下，随即挺直了腰板，笑得落落大方，手还悄悄勾住了你的小指。",
        affection: 2,
        sad: false,
      },
      {
        label: "假装没看见，拉着 TA 绕路走",
        result: "TA 被你拉着快步走开，回头看了一眼，小声问“那个人是谁呀”。",
        affection: 0,
        sad: true,
      },
      {
        label: "停下来和前任叙旧，把 TA 晾在一边",
        result: "TA 站在旁边等了好久，最后低头看自己的鞋尖，不说话了。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "lost-wallet",
    title: "钱包不见了",
    description: "你一摸口袋，心里一沉：钱包不见了。可能是刚才落在哪个摊子上了。",
    spots: ["any"],
    options: [
      {
        label: "冷静下来，先安抚 TA，再一起回去找",
        result: "TA 看你这么稳，也跟着冷静下来，两个人沿路回去找，最后在长椅上找到了。",
        affection: 2,
        sad: false,
      },
      {
        label: "慌了，怪 TA 走得太快没注意",
        result: "TA 愣在原地，眼圈有点红，小声说“对不起”。",
        affection: 0,
        sad: true,
      },
      {
        label: "让 TA 先垫钱，回去再说",
        result: "TA 默默掏出钱包付了钱，一路上都没怎么说话。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "sore-feet",
    title: "鞋磨脚了",
    description: "TA 走着走着脚步慢了下来，小声说鞋有点磨脚，脚后跟都红了。",
    spots: ["beach", "festival"],
    options: [
      {
        label: "蹲下来帮 TA 看看，背着 TA 走一段",
        result: "TA 趴在你背上，轻轻环住你的脖子，在你耳边说“你真好”。",
        affection: 2,
        sad: false,
      },
      {
        label: "说“忍一忍，前面就到了”",
        result: "TA 点点头继续走，可每一步都走得一瘸一拐的。",
        affection: 0,
        sad: true,
      },
      {
        label: "建议 TA 光脚走",
        result: "TA 看了看脚下的石子路，苦笑着说“还是算了吧”。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "phone-dead",
    title: "手机没电了",
    description: "正拍着照，手机屏幕一黑——没电了。今天的照片一张都还没来得及发。",
    spots: ["any"],
    options: [
      {
        label: "笑着说“没关系，今天的风景都记在心里了”",
        result: "TA 怔了一下，然后笑起来，说“那你要记住哦，不许忘”。",
        affection: 2,
        sad: false,
      },
      {
        label: "抱怨今天白出来了",
        result: "TA 收起相机一样的手势，小声说“早知道多带个充电宝”。",
        affection: 0,
        sad: true,
      },
      {
        label: "闷闷不乐，不说话",
        result: "气氛一下子冷了下来，TA 也不知道该说什么，只好跟着你慢慢走。",
        affection: 0,
        sad: true,
      },
    ],
  },
  {
    id: "friend-joins",
    title: "熟人要拼桌",
    description: "一个熟人热情地打招呼，还想拉把椅子坐下来和你们一起拼桌。",
    spots: ["cafe", "festival"],
    options: [
      {
        label: "礼貌拒绝，说今天是两个人的约会",
        result: "TA 听到“约会”两个字，眼睛弯成了月牙，桌子底下轻轻踢了你一下表示开心。",
        affection: 2,
        sad: false,
      },
      {
        label: "答应拼桌，约会变聚会",
        result: "TA 虽然也笑着聊天，但之后再也没提过两个人的话题。",
        affection: 0,
        sad: true,
      },
      {
        label: "让 TA 决定，自己躲到一边去",
        result: "TA 为难地看了看你，又看了看熟人，最后勉强笑了笑。",
        affection: 0,
        sad: true,
      },
    ],
  },
];

/** 按地点随机抽 2 个事件（不足 2 个就全取）。 */
export function pickDateEvents(spotId: string, count = 2): DateEvent[] {
  const pool = DATE_EVENTS.filter(event => event.spots.includes("any") || event.spots.includes(spotId));
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
