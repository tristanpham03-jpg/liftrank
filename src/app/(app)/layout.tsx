import { VerifiedProvider } from "@/components/community/verified";
import { AppShell } from "@/components/nav/app-shell";
import { communityEnabled, newLook } from "@/lib/community/flag";
import { getUserId, rpc, requireProfile } from "@/lib/data";
import { freshnessStamp } from "@/lib/freshness";
import { pushKey } from "@/lib/push/send";
import { recordingsEnabled } from "@/lib/recordings/r2";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // In parallel: the unread count doesn't need the profile (it answers for the signed-in user, or fails → 0).
  // The freshness stamp describes what this render saw; the client compares it later to decide whether cached pages need a refresh.
  const supabase = await createClient();
  const userId = await getUserId();
  const [profile, unread, unreadChats, verified, stamp, { data: active }] = await Promise.all([
    requireProfile(),
    rpc<number>(supabase, "unread_notification_count").catch(() => 0),
    communityEnabled() ? rpc<number>(supabase, "unread_chats").catch(() => 0) : 0,
    communityEnabled() ? rpc<string[]>(supabase, "verified_people").catch(() => []) : [],
    userId ? freshnessStamp(supabase, userId).catch(() => "") : Promise.resolve(""),
    // The workout in progress, for the floating pill on every other page.
    userId
      ? supabase.from("training_sessions").select("id, day_name, started_at").eq("user_id", userId).eq("status", "active").maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const session = active ? { id: active.id as string, name: active.day_name as string, startedAt: Date.parse(active.started_at as string) } : null;
  return (
    <AppShell username={profile.username} userId={profile.id} displayName={profile.display_name} avatarPath={profile.avatar_path} unread={unread} unreadChats={unreadChats} stamp={stamp} recordings={recordingsEnabled()} session={session} community={communityEnabled()} push={pushKey() !== null} look={newLook()}>
      <VerifiedProvider ids={verified}>{children}</VerifiedProvider>
    </AppShell>
  );
}
