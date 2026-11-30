import { ImageResponse } from "next/og";

// WooChat Favicon — official speech mark rendered at build time and injected
// as <link rel="icon"> into <head>. Features the signature vibrant orange
// bubble with the 3 horizontal ellipsis dots.

export const runtime = "edge";
// A square 192px asset is usable both as a browser icon and as the primary
// install icon in the PWA manifest.
export const size = { width: 192, height: 192 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FF6A00",
          borderRadius: 8,
        }}
      >
        {/* Inner white speech cutout */}
        <div
          style={{
            width: "22px",
            height: "16px",
            background: "#ffffff",
            borderRadius: 5,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "2px",
          }}
        >
          <div style={{ width: "3px", height: "3px", borderRadius: "50%", background: "#18181b" }} />
          <div style={{ width: "3px", height: "3px", borderRadius: "50%", background: "#18181b" }} />
          <div style={{ width: "3px", height: "3px", borderRadius: "50%", background: "#18181b" }} />
        </div>
      </div>
    ),
    { ...size },
  );
}
