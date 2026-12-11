// components/livestream/tuanzi.tsx
// 小团子直播画面：原创小团子形象（按参考图画的 SVG）+ 粉色直播间背景。
import type { CSSProperties } from "react";
import { TuanziIcon } from "@/components/cute-icons";

export { TuanziIcon };

export function TuanziScene({ label, style }: { label?: string; style?: CSSProperties }) {
  return (
    <div style={{
      position: "relative",
      width: "100%",
      aspectRatio: "16 / 9",
      background: "linear-gradient(135deg,#ffd6e7 0%,#ffb3c6 45%,#ff9ebb 100%)",
      overflow: "hidden",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      ...style,
    }}>
      <span style={{ position: "absolute", top: 10, left: 12, fontSize: 22, opacity: 0.9 }}>✦</span>
      <span style={{ position: "absolute", top: 26, right: 18, fontSize: 14, opacity: 0.8 }}>♥</span>
      <span style={{ position: "absolute", bottom: 14, left: 20, fontSize: 14, opacity: 0.8 }}>♥</span>
      <span style={{ position: "absolute", bottom: 22, right: 14, fontSize: 18, opacity: 0.9 }}>✦</span>
      <span style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: 120, height: 120, borderRadius: "50%", background: "rgba(255,255,255,.35)" }} />
      <TuanziIcon style={{ width: 110, height: 110, position: "relative", zIndex: 1 }} />
      {label ? (
        <span style={{ position: "absolute", bottom: 8, left: 0, right: 0, textAlign: "center", fontSize: 12, color: "#fff", textShadow: "0 1px 4px rgba(0,0,0,.3)", zIndex: 2 }}>{label}</span>
      ) : null}
    </div>
  );
}
