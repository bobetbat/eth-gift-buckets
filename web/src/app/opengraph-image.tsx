import { ImageResponse } from "next/og";

export const alt = "Gift Buckets: crypto gifts, one password";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#07563c", color: "#fbfffd" }}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", padding: "0 90px", gap: 70 }}>
          <svg width="260" height="260" viewBox="0 0 32 32">
            <path d="M5 11h22l-2.6 15.2A2.2 2.2 0 0 1 22.2 28H9.8a2.2 2.2 0 0 1-2.2-1.8Z" fill="#fbfffd" />
            <path d="M14 11h4v17h-4z" fill="#eebc33" />
            <path d="M16 10.5C12 10.5 9 8.5 10 6s5-1.5 6 4.500c1-6 5-7 6-4.500s-2 4.500-6 4.500Z" fill="none" stroke="#eebc33" strokeWidth="2.200" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 96, fontWeight: 700 }}>Gift Buckets</div>
            <div style={{ fontSize: 42, marginTop: 16 }}>Crypto gifts, one password</div>
          </div>
        </div>
        <div style={{ height: 28, background: "#eebc33" }} />
      </div>
    ),
    size,
  );
}
