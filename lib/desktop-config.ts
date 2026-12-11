import { DATE_ICON, LIVESTREAM_ICON, GACHA_ICON } from "@/lib/cute-icon-images";
import type { CustomAppIconId } from "@/lib/custom-app-types";

export type IconId =
  | "chat"
  | "diary"
  | "reading"
  | "cocreate"
  | "story"
  | "game"
  | "appmarket"
  | "checkphone"
  | "shopping"
  | "calendar"
  | "interview_magazine"
  | "mapmode"
  | "moments"
  | "group_chat"
  | "settings"
  | "theme"
  | "resources"
  | "resource_hub"
  | "characters"
  | "worldbuilder"
  | "qa"
  | "date"
  | "livestream"
  | "gacha";

// 桌面文件夹：以 folder: 前缀的 id 伪装成图标占一个格子参与拖拽/换页，
// 内容（名字 + 成员图标）另存 DesktopFolderMap。文件夹不允许进 dock。
export type FolderIconId = `folder:${string}`;

export function isFolderIconId(id: string): id is FolderIconId {
  return id.startsWith("folder:");
}

export function createFolderIconId(): FolderIconId {
  return `folder:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export type DesktopIconId = IconId | CustomAppIconId | FolderIconId;

export type IconPosition = { id: DesktopIconId; row: number; col: number };

export type IconMeta = {
  id: IconId;
  label: string;
  tone: string;
  placeholder: boolean;
  path?: string;
};

export const PAGE_1_DEFAULT: IconId[] = ["chat", "diary", "calendar", "checkphone", "shopping", "reading", "interview_magazine"];

export const PAGE_2_DEFAULT: IconId[] = [
  "cocreate",
  "game",
  "appmarket",
  "story",
  "mapmode",
  "date",
  "livestream",
  "gacha"
];

// 第三页默认图标：右半边 2×2 排布（左半边留给日历组件），位置见 createDefaultDesktopIconLayout
export const PAGE_3_DEFAULT: IconId[] = ["worldbuilder", "qa", "resource_hub"];

export const DOCK_DEFAULT: IconId[] = ["settings", "theme", "resources", "characters"];

export const ICONS: Record<IconId, IconMeta> = {
  chat: { id: "chat", label: "\u804a\u5929", tone: "var(--c-icon-green)", placeholder: false },
  diary: { id: "diary", label: "手记", tone: "var(--c-icon-violet)", placeholder: false },
  reading: { id: "reading", label: "\u9605\u8BFB", tone: "var(--c-icon-amber)", placeholder: false },
  cocreate: { id: "cocreate", label: "共创", tone: "var(--c-icon-cocreate, #c8b58a)", placeholder: false },
  story: { id: "story", label: "\u5267\u60C5", tone: "var(--c-icon-story, #8b6f52)", placeholder: false },
  game: { id: "game", label: "游戏", tone: "var(--c-icon-blue)", placeholder: false },
  appmarket: { id: "appmarket", label: "应用市场", tone: "var(--c-icon-teal)", placeholder: false },
  checkphone: { id: "checkphone", label: "查手机", tone: "var(--c-icon-slate)", placeholder: false },
  shopping: { id: "shopping", label: "\u8D2D\u7269", tone: "var(--c-icon-amber)", placeholder: false },
  calendar: { id: "calendar", label: "\u65E5\u5386", tone: "var(--c-icon-rose)", placeholder: true },
  interview_magazine: { id: "interview_magazine", label: "在场", tone: "var(--c-icon-lilac)", placeholder: false },
  mapmode: { id: "mapmode", label: "冒险", tone: "var(--c-icon-amber)", placeholder: false },
  moments: { id: "moments", label: "\u670B\u53CB\u5708", tone: "var(--c-icon-lilac)", placeholder: false },
  group_chat: { id: "group_chat", label: "\u7FA4\u804A", tone: "var(--c-icon-teal)", placeholder: false },
  settings: { id: "settings", label: "设置", tone: "var(--c-icon-slate)", placeholder: false },
  theme: { id: "theme", label: "\u4E3B\u9898", tone: "var(--c-icon-violet)", placeholder: true },
  resources: { id: "resources", label: "\u8D44\u6E90\u5E93", tone: "var(--c-icon-teal)", placeholder: false },
  resource_hub: { id: "resource_hub", label: "资源集市", tone: "var(--c-icon-amber)", placeholder: false },
  characters: {
    id: "characters",
    label: "\u89D2\u8272",
    tone: "var(--c-icon-lilac)",
    placeholder: false,
    path: "/characters"
  },
  worldbuilder: {
    id: "worldbuilder",
    label: "筑境",
    tone: "var(--c-icon-amber)",
    placeholder: false,
    path: "/world-builder"
  },
  qa: { id: "qa", label: "工坊", tone: "var(--c-icon-qa, #4a505c99)", placeholder: false },
  date: { id: "date", label: "约会", tone: "var(--c-icon-rose)", placeholder: false },
  livestream: { id: "livestream", label: "嘀哩嘀哩", tone: "var(--c-icon-blue)", placeholder: false },
  gacha: { id: "gacha", label: "抽卡", tone: "var(--c-icon-amber)", placeholder: false },
};

// 三个新 App 的桌面图标用精致吉祥物图片（public/icons/），与小团子同一套粉彩风格。
// 用户在主题里给图标换了皮肤时，皮肤优先于这里的默认图。
export const BUILTIN_ICON_IMAGES: Partial<Record<IconId, string>> = {
  date: DATE_ICON,
  livestream: LIVESTREAM_ICON,
  gacha: GACHA_ICON,
};
