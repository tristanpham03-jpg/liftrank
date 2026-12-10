import { ImageResponse } from "next/og";
import { STARTUP_SIZES } from "@/lib/startup";

/**
 * iPhone home-screen launch screen: the SBLift wordmark (the plate mark + name)
 * on the light look's navy-tinted background, so starting the app never flashes.
 * Built once at deploy time for each device size.
 */
export const dynamic = "force-static";

const NAVY = "#23395B";

const SIZES = STARTUP_SIZES.map(([w, h, r]) => `${w * r}x${h * r}`);

export function generateStaticParams() {
  return SIZES.map((size) => ({ size }));
}

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  if (!SIZES.includes(size)) return new Response("Not found", { status: 404 });
  const [width, height] = size.split("x").map(Number);
  const scale = width / 390;
  const u = (n: number) => n * scale * 2; // the mark's 24-unit grid, at 44 pt
  const plate = (x: number, top: number, w: number, h: number) => (
    <div style={{ position: "absolute", left: u(x), top: u(top), width: u(w), height: u(h), borderRadius: u(1.6), background: NAVY }} />
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#E1E3E3" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 * scale }}>
          <div style={{ position: "relative", display: "flex", width: u(24), height: u(24) }}>
            <div style={{ position: "absolute", left: 0, top: u(11), width: u(24), height: u(2), borderRadius: u(1), background: NAVY, opacity: 0.45 }} />
            {plate(4, 2, 4.2, 20)}
            {plate(9.6, 2, 4.2, 20)}
            {plate(15.2, 6, 3.4, 12)}
          </div>
          <div style={{ fontSize: 34 * scale, fontWeight: 700, letterSpacing: -1 * scale, color: NAVY }}>SBLift</div>
        </div>
      </div>
    ),
    { width, height, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
