// components/cute-icons.tsx
// 三个新 App 的手绘 SVG 图标（统一风格：粉白配色、圆角、细描边、小装饰）。
// 约会 = 爱心（粉色蝴蝶结 + 星星点缀）；抽卡 = 礼物盒（蝴蝶结 + 闪光）；嘀哩嘀哩 = 小团子。
// 小团子按参考图画：圆乎乎白色身子、奶油小揪揪、大眼睛带高光、腮红、粉色蝴蝶结。
import type { CSSProperties } from "react";

const OUTLINE = "#7c4a3a";
const PINK = "#ff8fab";
const PINK_DEEP = "#ff5c8a";
const PINK_LIGHT = "#ffc2d4";
const CREAM = "#fffaf5";
const BLUSH = "#ffb3c6";

type IconProps = { className?: string; style?: CSSProperties };

function Sparkle({ x, y, s = 1, fill = "#ffd166" }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      d={`M ${x} ${y - 4 * s} Q ${x + 1.2 * s} ${y - 1.2 * s} ${x + 4 * s} ${y} Q ${x + 1.2 * s} ${y + 1.2 * s} ${x} ${y + 4 * s} Q ${x - 1.2 * s} ${y + 1.2 * s} ${x - 4 * s} ${y} Q ${x - 1.2 * s} ${y - 1.2 * s} ${x} ${y - 4 * s} Z`}
      fill={fill}
    />
  );
}

function Bow({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M 0 0 L -11 -7 Q -15 -1 -11 5 L 0 0 Z" fill={PINK_LIGHT} stroke={OUTLINE} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M 0 0 L 11 -7 Q 15 -1 11 5 L 0 0 Z" fill={PINK_LIGHT} stroke={OUTLINE} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M -2 5 L -5 12 L 1 11 Z" fill={PINK} stroke={OUTLINE} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M 2 5 L 5 12 L -1 11 Z" fill={PINK} stroke={OUTLINE} strokeWidth={1.4} strokeLinejoin="round" />
      <circle cx={0} cy={0} r={3.4} fill={PINK} stroke={OUTLINE} strokeWidth={1.6} />
      <circle cx={-8} cy={-2} r={1.1} fill="#fff" opacity={0.9} />
    </g>
  );
}

/** 小团子：圆乎乎白色身子、奶油小揪揪、大眼睛、腮红、粉色蝴蝶结。 */
export function TuanziIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden="true">
      <Sparkle x={8} y={12} s={0.9} fill={PINK} />
      <path d="M 52 10 C 54 13 54 17 52 19 C 50 17 50 13 52 10 Z" fill={PINK_LIGHT} />
      <circle cx={58} cy={46} r={2} fill={PINK_LIGHT} />
      {/* 身体 */}
      <ellipse cx={32} cy={37} rx={23} ry={21} fill={CREAM} stroke={OUTLINE} strokeWidth={2} />
      {/* 小揪揪 */}
      <path d="M 26 18 Q 24 9 31 8 Q 38 7 37 13 Q 36 17 31 17 Q 28 17 26 18 Z" fill="#fff3e0" stroke={OUTLINE} strokeWidth={1.8} strokeLinejoin="round" />
      {/* 小手小脚 */}
      <ellipse cx={10.5} cy={40} rx={4.5} ry={5.5} fill={CREAM} stroke={OUTLINE} strokeWidth={1.8} transform="rotate(-18 10.5 40)" />
      <ellipse cx={53.5} cy={40} rx={4.5} ry={5.5} fill={CREAM} stroke={OUTLINE} strokeWidth={1.8} transform="rotate(18 53.5 40)" />
      <ellipse cx={22} cy={55} rx={6} ry={4.5} fill={CREAM} stroke={OUTLINE} strokeWidth={1.8} />
      <ellipse cx={42} cy={55} rx={6} ry={4.5} fill={CREAM} stroke={OUTLINE} strokeWidth={1.8} />
      {/* 腮红 */}
      <ellipse cx={17} cy={43} rx={4.6} ry={3} fill={BLUSH} opacity={0.75} />
      <ellipse cx={47} cy={43} rx={4.6} ry={3} fill={BLUSH} opacity={0.75} />
      <path d="M 15 42 l 1.6 2 M 18 41.5 l 1.6 2 M 45 42 l 1.6 2 M 48 41.5 l 1.6 2" stroke="#e87a9a" strokeWidth={1} strokeLinecap="round" />
      {/* 眼睛 */}
      <ellipse cx={23} cy={35} rx={4.6} ry={5.6} fill="#4a2c2a" />
      <ellipse cx={41} cy={35} rx={4.6} ry={5.6} fill="#4a2c2a" />
      <circle cx={24.6} cy={32.8} r={1.8} fill="#fff" />
      <circle cx={42.6} cy={32.8} r={1.8} fill="#fff" />
      <circle cx={21.8} cy={37.2} r={0.9} fill="#fff" opacity={0.85} />
      <circle cx={39.8} cy={37.2} r={0.9} fill="#fff" opacity={0.85} />
      <path d="M 18.5 29.5 Q 17 28 16 27 M 45.5 29.5 Q 47 28 48 27" stroke={OUTLINE} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      {/* 嘴 */}
      <path d="M 29 45 Q 32 47.5 35 45" stroke={OUTLINE} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      {/* 蝴蝶结 */}
      <Bow x={45} y={17} s={1} />
      {/* 身上高光 */}
      <ellipse cx={20} cy={24} rx={5} ry={3} fill="#fff" opacity={0.65} transform="rotate(-24 20 24)" />
    </svg>
  );
}

/** 约会：粉色爱心 + 蝴蝶结 + 星星点缀。 */
export function DateHeartIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden="true">
      <Sparkle x={9} y={14} s={0.9} fill={PINK} />
      <Sparkle x={55} y={20} s={0.8} fill="#ffd166" />
      <path d="M 53 48 C 55 51 55 55 53 57 C 51 55 51 51 53 48 Z" fill={PINK_LIGHT} />
      <circle cx={10} cy={46} r={2.2} fill={PINK_LIGHT} />
      <path
        d="M 32 54 C 20 44 10 36 10 25 C 10 17 16 12 22 12 C 26 12 30 15 32 19 C 34 15 38 12 42 12 C 48 12 54 17 54 25 C 54 36 44 44 32 54 Z"
        fill={PINK}
        stroke={OUTLINE}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path d="M 32 54 C 20 44 10 36 10 25 C 10 17 16 12 22 12 C 26 12 30 15 32 19 C 34 15 38 12 42 12 C 48 12 54 17 54 25 C 54 36 44 44 32 54 Z" fill="url(#dateHeartGrad)" stroke="none" opacity={0.35} />
      <defs>
        <linearGradient id="dateHeartGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="55%" stopColor="#ff5c8a" stopOpacity="0" />
          <stop offset="100%" stopColor="#d6336c" />
        </linearGradient>
      </defs>
      <ellipse cx={21} cy={22} rx={4.5} ry={2.6} fill="#fff" opacity={0.7} transform="rotate(-24 21 22)" />
      <circle cx={42} cy={24} r={1.6} fill="#fff" opacity={0.9} />
      <path d="M 32 47 L 32 40" stroke={PINK_DEEP} strokeWidth={1.4} strokeLinecap="round" opacity={0.6} />
      <Bow x={24} y={13} s={0.85} />
      <path d="M 47 40 l 1.8 3.6 3.6 1.8 -3.6 1.8 -1.8 3.6 -1.8 -3.6 -3.6 -1.8 3.6 -1.8 Z" fill="#fff" opacity={0.9} />
    </svg>
  );
}

/** 抽卡：可爱礼物盒 + 蝴蝶结 + 闪光。 */
export function GachaGiftIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden="true">
      <Sparkle x={8} y={16} s={0.9} fill="#ffd166" />
      <Sparkle x={56} y={14} s={0.8} fill={PINK} />
      <circle cx={57} cy={44} r={2} fill={PINK_LIGHT} />
      <circle cx={9} cy={44} r={2} fill={PINK_LIGHT} />
      {/* 盒身 */}
      <rect x={13} y={28} width={38} height={26} rx={5} fill={PINK} stroke={OUTLINE} strokeWidth={2} />
      <rect x={13} y={28} width={38} height={26} rx={5} fill="url(#gachaBoxGrad)" stroke="none" />
      <defs>
        <linearGradient id="gachaBoxGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#d6336c" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      {/* 丝带 */}
      <rect x={29} y={28} width={6} height={26} fill={CREAM} stroke={OUTLINE} strokeWidth={1.4} />
      {/* 盒盖 */}
      <rect x={10} y={20} width={44} height={10} rx={4} fill={CREAM} stroke={OUTLINE} strokeWidth={2} />
      <rect x={29} y={20} width={6} height={10} fill={PINK_LIGHT} stroke={OUTLINE} strokeWidth={1.4} />
      {/* 蝴蝶结 */}
      <Bow x={32} y={18} s={1.05} />
      {/* 高光 + 小爱心 */}
      <ellipse cx={20} cy={38} rx={3.4} ry={5} fill="#fff" opacity={0.55} transform="rotate(-12 20 38)" />
      <path d="M 44 46 C 42 44 41 42.4 41 41.2 C 41 39.8 43.4 39.4 44 40.6 C 44.6 39.4 47 39.8 47 41.2 C 47 42.4 46 44 44 46 Z" fill="#fff" opacity={0.95} />
      <path d="M 50 34 l 1.6 3.2 3.2 1.6 -3.2 1.6 -1.6 3.2 -1.6 -3.2 -3.2 -1.6 3.2 -1.6 Z" fill="#fff" opacity={0.9} />
    </svg>
  );
}
