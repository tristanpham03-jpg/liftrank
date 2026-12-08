import { notFound } from "next/navigation";
import { ShellSkeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

/** Dev-only: the startup skeleton for a path (?p=/progress), to compare with the real page. */
export default async function SkeletonsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.LR_DEV_ROUTES !== "1") notFound();
  const { p } = await searchParams;
  return <ShellSkeleton pathname={p ?? "/training"} />;
}
