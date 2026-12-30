import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#f5f8f6" }}>
        <svg width="140" height="140" viewBox="0 0 32 32">
          <path d="M5 11h22l-2.600 15.200A2.200 2.200 0 0 1 22.200 28H9.800a2.200 2.200 0 0 1-2.200-1.800Z" fill="#07563c" />
          <path d="M14 11h4v17h-4z" fill="#eebc33" />
          <path d="M16 10.500C12 10.500 9 8.500 10 6s5-1.500 6 4.500c1-6 5-7 6-4.500s-2 4.500-6 4.500Z" fill="none" stroke="#eebc33" strokeWidth="2.200" />
        </svg>
      </div>
    ),
    size,
  );
}
