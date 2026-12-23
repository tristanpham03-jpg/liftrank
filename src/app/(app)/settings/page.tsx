import type { Metadata } from "next";
import { MessageNotificationsSetting } from "@/components/community/message-notifications";
import { PageHeader } from "@/components/ui/misc";
import { communityEnabled } from "@/lib/community/flag";
import { requireProfile, rpc } from "@/lib/data";
import { pushKey } from "@/lib/push/send";
import { createClient } from "@/lib/supabase/server";
import type { PersonalRecord } from "@/lib/types";
import { AvatarField } from "./avatar-field";
import { SettingsForm } from "./settings-form";
import { TrainingTipsToggle } from "./training-tips-toggle";
import { RestTimerSetting } from "./rest-timer-setting";
import { LookPicker } from "./look-picker";
import { SettingsTabs, TabPanel } from "./settings-tabs";
import { isSettingsTab } from "./tabs";
import { VideoStorage } from "@/components/recordings/video-storage";
import { recordingsEnabled } from "@/lib/recordings/r2";
import { RECORDING_COLUMNS, type Recording, type RecordingUsage } from "@/lib/recordings/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const profile = await requireProfile();
  const supabase = await createClient();
  const recordings = recordingsEnabled();
  const key = pushKey();
  const [prs, { data: settings }, usage, recPage] = await Promise.all([
    rpc<PersonalRecord[]>(supabase, "get_prs", { p_user_id: null }),
    supabase.from("user_settings").select("*").eq("user_id", profile.id).maybeSingle(),
    recordings ? rpc<RecordingUsage>(supabase, "get_recording_usage").catch(() => null) : Promise.resolve(null),
    recordings
      ? supabase.from("personal_recordings").select(`${RECORDING_COLUMNS}, exercise:exercises(name, slug)`).eq("user_id", profile.id).order("created_at", { ascending: false }).limit(13)
      : Promise.resolve({ data: null }),
  ]);
  const recItems = (recPage.data ?? []) as unknown as Recording[];
  return (
    <>
      <PageHeader back="/profile" title="Settings" />
      <SettingsTabs initial={isSettingsTab(tab) ? tab : "profile"}>
        <TabPanel tab="profile" className="mb-6">
          <AvatarField userId={profile.id} name={profile.display_name || profile.username} path={profile.avatar_path} />
        </TabPanel>
        <SettingsForm profile={profile} community={communityEnabled()} prExercises={prs.map((p) => ({ id: p.exercise_id, name: p.exercise_name }))} />
        <TabPanel tab="training" className="mt-6">
          <TrainingTipsToggle initial={(settings as { training_tips?: boolean } | null)?.training_tips !== false} />
          <RestTimerSetting initial={(settings as { rest_timer_seconds?: number | null } | null)?.rest_timer_seconds ?? null} />
        </TabPanel>
        <TabPanel tab="app">
          {key ? <MessageNotificationsSetting userId={profile.id} pushKey={key} /> : null}
          <LookPicker />
          {usage ? <VideoStorage initialUsage={usage} initial={{ items: recItems.slice(0, 12), more: recItems.length > 12 }} /> : null}
        </TabPanel>
      </SettingsTabs>
    </>
  );
}
