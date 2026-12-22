// Shared renderer for the generated Open Graph / Twitter card image (1200x630).
// Drawn with next/og's ImageResponse; no external assets or network fetches.

import { ImageResponse } from "next/og";
import { OG_ALT, OG_CONTENT_TYPE, OG_SIZE } from "./og-meta";

export { OG_ALT, OG_CONTENT_TYPE, OG_SIZE };

const HAIRLINE = "rgba(255,255,255,0.12)";
const MUTED = "#8b8f99";

export function renderOgImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 80px",
          backgroundColor: "#050506",
          backgroundImage: "linear-gradient(135deg, #101217 0%, #050506 55%)",
          color: "#f5f5f7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 52,
                height: 52,
                border: `1px solid ${HAIRLINE}`,
                fontSize: 30,
                fontWeight: 700,
                letterSpacing: -1,
              }}
            >
              Q
            </div>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, letterSpacing: 6 }}>QRIOSERA</div>
          </div>
          <div style={{ display: "flex", fontSize: 16, letterSpacing: 4, color: MUTED }}>PLATFORM / BETA</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", fontSize: 18, letterSpacing: 5, color: "#93beff" }}>DEVELOPER API</div>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 700, lineHeight: 1.02, letterSpacing: -2, maxWidth: 900 }}>
            The developer API for QrioSera-1
          </div>
          <div style={{ display: "flex", fontSize: 26, lineHeight: 1.35, color: "#c4c7ce", maxWidth: 860 }}>
            A 29.4M-parameter story model trained from scratch. API keys, a live playground, real usage logs and
            honest limits — free during beta.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 24,
            borderTop: `1px solid ${HAIRLINE}`,
            fontSize: 18,
            color: MUTED,
            letterSpacing: 1,
          }}
        >
          <div style={{ display: "flex", color: "#f5f5f7" }}>qriosera.duckdns.org</div>
          <div style={{ display: "flex" }}>POST /v1/generations · OPENAPI 3.1 · APACHE-2.0</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
