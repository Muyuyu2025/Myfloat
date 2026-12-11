// components/livestream/tuanzi.tsx
// 小团子直播画面：原创小团子吉祥物图片（lib/cute-icon-images.ts 内嵌）+ 粉蓝直播间背景。
import type { CSSProperties } from "react";
import { LIVESTREAM_ICON } from "@/lib/cute-icon-images";

export function TuanziIcon({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <img
      src={LIVESTREAM_ICON}
      alt="小团子"
      className={className}
      style={{ objectFit: "cover", borderRadius: "30%", ...style }}
      draggable={false}
    />
  );
}

export function TuanziScene({ label, style }: { label?: string; style?: CSSProperties }) {
  return (
    <div className="ca-stage" style={style}>
      <span className="ca-stage-deco" style={{ top: 14, left: 18, fontSize: 20 }}>✦</span>
      <span className="ca-stage-deco" style={{ top: 34, right: 24, fontSize: 15, animationDelay: "0.5s" }}>♥</span>
      <span className="ca-stage-deco" style={{ bottom: 30, left: 30, fontSize: 14, animationDelay: "1s" }}>♥</span>
      <span className="ca-stage-deco" style={{ bottom: 44, right: 20, fontSize: 19, animationDelay: "0.8s" }}>✦</span>
      <span className="ca-stage-deco" style={{ top: 18, left: "32%", fontSize: 12, animationDelay: "1.4s" }}>✦</span>
      <span className="ca-stage-deco" style={{ top: 52, right: "30%", fontSize: 11, animationDelay: "1.9s" }}>♥</span>
      <img src={LIVESTREAM_ICON} alt="小团子" className="ca-stage-mascot" draggable={false} />
      {label ? <span className="ca-stage-label">{label}</span> : null}
    </div>
  );
}
