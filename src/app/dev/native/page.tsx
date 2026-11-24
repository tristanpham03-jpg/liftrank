import { notFound } from "next/navigation";
import { NativeChecks } from "./native-checks";

// Decided per request (the dev flag is read at runtime, never baked in at build).
export const dynamic = "force-dynamic";

/**
 * Dev-only: buttons for each native feature of the iPhone app (haptics, link share, image share), for checking
 * a Simulator or device build (docs/ios-app.md). Not available in production builds unless LR_DEV_ROUTES=1.
 */
export default function NativeChecksPage() {
  if (process.env.NODE_ENV === "production" && process.env.LR_DEV_ROUTES !== "1") notFound();
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pt-[calc(env(safe-area-inset-top)+24px)] pb-10">
      <h1 className="text-2xl font-semibold">Native checks</h1>
      <NativeChecks />
    </main>
  );
}
