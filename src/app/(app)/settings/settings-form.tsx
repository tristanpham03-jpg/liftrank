"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { Switch } from "radix-ui";
import { useEffect, useState, useTransition } from "react";
import { useVerified } from "@/components/community/verified";
import { GymBoardOptIn } from "@/components/gyms/gym-opt-in";
import { GymPicker } from "@/components/gyms/gym-picker";
import { Button } from "@/components/ui/button";
import { FormMessage, Hint, Input, Label, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { Glider } from "@/components/ui/motion";
import type { Gym, LiftVisibility, MyProfile, ProfileVisibility, WeightUnit } from "@/lib/types";
import { deleteAccount, saveProfile, saveSettings } from "./actions";
import { ExportData } from "./export-data";
import { TabPanel } from "./settings-tabs";

type Msg = { tone: "error" | "success"; text: string } | null;

function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="glide groove flex gap-1 rounded-[14px] bg-white/[0.06] border border-white/10 p-1">
      <Glider className="pearl rounded-[10px]" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-[10px] py-2 text-sm font-semibold",
            value === o.value ? "text-accent-ink" : "text-fg-3 hover:text-fg-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <label htmlFor={id} className="text-fg">
        {label}
      </label>
      <Switch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className="relative h-7 w-12 shrink-0 rounded-full bg-white/10 data-[state=checked]:bg-accent-fill transition-colors"
      >
        <Switch.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-fg transition-transform data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-accent-ink" />
      </Switch.Root>
    </div>
  );
}

export function SettingsForm({ profile, prExercises, community = false }: { profile: MyProfile; community?: boolean; prExercises: { id: string; name: string }[] }) {
  const s = profile.settings;
  const verified = useVerified(profile.id);
  const [gym, setGym] = useState<Gym | null>(profile.primary_gym);
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [unit, setUnit] = useState<WeightUnit>(profile.preferred_unit);
  const [profileVis, setProfileVis] = useState<ProfileVisibility>(profile.profile_visibility);
  const [defaultVis, setDefaultVis] = useState<LiftVisibility>(s.default_visibility);
  const [notify, setNotify] = useState({
    friendRequests: s.notify_friend_requests,
    passed: s.notify_passed,
    firstPlace: s.notify_first_place,
    groupJoins: s.notify_group_joins,
    follows: s.notify_follows !== false,
    comments: s.notify_comments !== false,
    likes: s.notify_likes !== false,
  });
  const [featured, setFeatured] = useState<string[]>(s.featured_exercise_ids ?? []);
  // Only with Community on, and a database that has the setting.
  const canSuggest = community && s.suggest_me !== undefined;
  const [suggestMe, setSuggestMe] = useState(s.suggest_me !== false);
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  // "Settings saved" confirms, then gets out of the way.
  useEffect(() => {
    if (msg?.tone !== "success") return;
    const t = setTimeout(() => setMsg((m) => (m === msg ? null : m)), 2400);
    return () => clearTimeout(t);
  }, [msg]);
  const [deleteMsg, setDeleteMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  // What was last saved: the Save button only shows once something differs from it.
  const [saved, setSaved] = useState(() => snapshot());
  function snapshot() {
    return JSON.stringify([displayName, bio, unit, profileVis, defaultVis, notify, featured, suggestMe]);
  }
  const dirty = snapshot() !== saved;

  function save() {
    setMsg(null);
    start(async () => {
      const a = await saveProfile({ displayName, bio, preferredUnit: unit, profileVisibility: profileVis });
      if (!a.ok) return setMsg({ tone: "error", text: a.error });
      const b = await saveSettings({
        defaultVisibility: defaultVis,
        notifyFriendRequests: notify.friendRequests,
        notifyPassed: notify.passed,
        notifyFirstPlace: notify.firstPlace,
        notifyGroupJoins: notify.groupJoins,
        featuredExerciseIds: featured,
        ...(community ? { community: { follows: notify.follows, comments: notify.comments, likes: notify.likes } } : {}),
        ...(canSuggest ? { suggestMe } : {}),
      });
      setMsg(b.ok ? { tone: "success", text: "Settings saved." } : { tone: "error", text: b.error });
      if (b.ok) setSaved(snapshot());
    });
  }

  return (
    <>
      <TabPanel tab="profile">
      <section className="space-y-5">
        <h2 className="sr-only">Profile</h2>
        <div>
          <Label htmlFor="displayName">Name</Label>
          <Input id="displayName" value={displayName} maxLength={40} onChange={(e) => setDisplayName(e.target.value)} />
          <Hint>
            Your username is @{profile.username}.{" "}
            <Link href="/onboarding" className="tap underline underline-offset-4">
              Change it
            </Link>
            {verified ? <span className="mt-1 block">Changing your name or username removes your verified badge.</span> : null}
          </Hint>
        </div>
        <div>
          <Label htmlFor="bio">Bio</Label>
          <Textarea id="bio" value={bio} maxLength={160} onChange={(e) => setBio(e.target.value)} />
        </div>
        <div>
          <Label>Who can see your bio and records</Label>
          <Segmented
            label="Profile visibility"
            value={profileVis}
            onChange={setProfileVis}
            options={[
              { value: "public", label: "Everyone" },
              { value: "friends", label: "Friends" },
              { value: "private", label: "Only me" },
            ]}
          />
          <Hint>Your name and username always show on leaderboards you appear on.</Hint>
        </div>
        {canSuggest && profileVis === "public" ? (
          <div>
            <Toggle id="suggest-me" label="Suggest me to other people" checked={suggestMe} onChange={setSuggestMe} />
            <Hint>If you post to Community, you can show up under Suggested in Find people.</Hint>
          </div>
        ) : null}
        {prExercises.length ? (
          <fieldset>
            <legend className="block text-sm font-medium text-fg-2 mb-1.5">Featured lifts (up to 6)</legend>
            <div className="flex flex-wrap gap-2">
              {prExercises.map((e) => {
                const on = featured.includes(e.id);
                return (
                  <button
                    key={e.id}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && featured.length >= 6}
                    onClick={() => setFeatured(on ? featured.filter((x) => x !== e.id) : [...featured, e.id])}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-sm font-medium disabled:opacity-40",
                      on ? "border-transparent pearl" : "border-white/10 text-fg-2",
                    )}
                  >
                    {e.name}
                  </button>
                );
              })}
            </div>
            <Hint>Featured lifts are listed first on your profile.</Hint>
          </fieldset>
        ) : null}
      </section>
      </TabPanel>

      <TabPanel tab="training" className="space-y-10">
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Gym</h2>
          <p className="mt-1 text-sm text-fg-3">Self-reported. Changes save right away.</p>
        </div>
        <GymPicker gym={profile.primary_gym} onChange={setGym} />
        {gym ? <GymBoardOptIn initial={profile.public_leaderboard_opt_in} /> : null}
      </section>

      <section className="space-y-5">
        <h2 className="text-lg font-semibold">Lifts</h2>
        <div>
          <Label>Units</Label>
          <Segmented label="Units" value={unit} onChange={setUnit} options={[{ value: "lb", label: "Pounds (lb)" }, { value: "kg", label: "Kilograms (kg)" }]} />
        </div>
        <div>
          <Label>New lifts are visible to</Label>
          <Segmented
            label="Default lift visibility"
            value={defaultVis === "groups" ? "public" : defaultVis}
            onChange={(v) => setDefaultVis(v)}
            options={[
              { value: "public", label: "Public" },
              { value: "friends", label: "Friends" },
              { value: "private", label: "Private" },
            ]}
          />
          <Hint>You can change this for any single lift next to Submit.</Hint>
        </div>
      </section>
      </TabPanel>

      <TabPanel tab="app">
      <section>
        <h2 className="text-lg font-semibold mb-2">Notifications</h2>
        <div className="divide-y divide-white/[0.06] comm:rounded-[20px] comm:px-4 comm:shadow-[var(--raised-shadow)] comm:[background:var(--raised)]">
          <Toggle id="n-friends" label="Friend requests" checked={notify.friendRequests} onChange={(v) => setNotify({ ...notify, friendRequests: v })} />
          {community ? (
            <>
              <Toggle id="n-follows" label="New followers" checked={notify.follows} onChange={(v) => setNotify({ ...notify, follows: v })} />
              <Toggle id="n-comments" label="Comments and replies" checked={notify.comments} onChange={(v) => setNotify({ ...notify, comments: v })} />
              <Toggle id="n-likes" label="Likes" checked={notify.likes} onChange={(v) => setNotify({ ...notify, likes: v })} />
            </>
          ) : null}
          <Toggle id="n-passed" label="Someone passes you" checked={notify.passed} onChange={(v) => setNotify({ ...notify, passed: v })} />
          <Toggle id="n-first" label="Someone takes your first place" checked={notify.firstPlace} onChange={(v) => setNotify({ ...notify, firstPlace: v })} />
          <Toggle id="n-joins" label="New members in groups you run" checked={notify.groupJoins} onChange={(v) => setNotify({ ...notify, groupJoins: v })} />
        </div>
      </section>

      </TabPanel>

      {/* Unsaved changes from any tab: one Save, floating above the tab bar. */}
      {dirty || msg ? (
        <div className="bottom-action sticky bottom-[calc(var(--nav-height)+var(--safe-bottom)+8px)] z-20 mt-8 space-y-3 md:bottom-4">
          {msg?.tone === "success" ? (
            <p key={msg.text + String(saved)} className="pulse-ok glass mx-auto mb-2 flex w-fit items-center gap-2 rounded-full px-4 py-2 text-[15px] font-medium" role="status">
              <Check size={16} className="text-success" aria-hidden />
              {msg.text}
            </p>
          ) : (
            <FormMessage tone={msg?.tone}>{msg?.text}</FormMessage>
          )}
          {dirty ? (
            <Button size="lg" block onClick={save} disabled={pending} className="shadow-lg">
              {pending ? "Saving…" : "Save settings"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <TabPanel tab="account">
      <section className="space-y-4">
        <h2 className="sr-only">Account</h2>
        <p className="px-1 text-sm text-fg-3">
          Signed in as <span className="font-medium text-fg-2">@{profile.username}</span>
        </p>
        {profile.is_moderator ? (
          <Link href="/moderation" className="glass-flat flex min-h-12 items-center rounded-[14px] px-4 text-[15px] font-medium">
            Moderation queue
          </Link>
        ) : null}
        <ExportData />
        <form action="/auth/signout" method="post">
          <Button type="submit" variant="secondary" block>
            Sign out
          </Button>
        </form>
        <details className="rounded-[var(--radius-panel)] border border-danger/30 px-4 py-3">
          <summary className="cursor-pointer font-medium text-danger">Delete account</summary>
          <div className="mt-3 space-y-3">
            <p className="text-sm text-fg-2">
              This permanently deletes your profile, lifts, friends and notifications. Groups you own pass to another member, or are deleted
              if you’re the only one. Past group records stay, shown as “Deleted user”.{community ? " Your posts, photos and comments go too, and your chats are removed for both people." : ""}
            </p>
            <div>
              <Label htmlFor="confirm">Type your username to confirm</Label>
              <Input id="confirm" value={confirm} autoCapitalize="none" onChange={(e) => setConfirm(e.target.value)} placeholder={profile.username ?? ""} />
            </div>
            <FormMessage tone={deleteMsg?.tone}>{deleteMsg?.text}</FormMessage>
            <Button
              variant="danger"
              block
              disabled={pending || confirm.trim().toLowerCase() !== profile.username}
              onClick={() =>
                start(async () => {
                  const res = await deleteAccount(confirm);
                  if (res && !res.ok) setDeleteMsg({ tone: "error", text: res.error });
                })
              }
            >
              Permanently delete my account
            </Button>
          </div>
        </details>
      </section>
      </TabPanel>
    </>
  );
}
