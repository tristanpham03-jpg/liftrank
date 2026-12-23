import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBar } from "@/components/community/post-card";
import { PeopleList } from "@/components/community/person-row";
import { BackButton } from "@/components/nav/back-button";
import { Button } from "@/components/ui/button";
import { EmptyState, SectionTitle } from "@/components/ui/misc";
import { communityEnabled } from "@/lib/community/flag";
import type { NearPerson } from "@/lib/community/people";
import { requireProfile, rpc } from "@/lib/data";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Gym } from "@/lib/types";
import { GymSwitch } from "./gym-switch";
import { NearListing } from "./listing";

export const metadata: Metadata = { title: "SBL near me" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NearPage({ searchParams }: { searchParams: Promise<{ gym?: string }> }) {
  if (!communityEnabled()) notFound();
  const { gym: asked } = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();
  const mine = me.primary_gym?.status === "approved" ? me.primary_gym : null;
  const other = asked && UUID.test(asked) && asked !== mine?.id;
  const [{ data: listed }, elsewhere] = await Promise.all([
    supabase.from("near_me").select("show_gym").eq("user_id", me.id).maybeSingle(),
    other ? supabase.from("gyms").select("id, name, address, city, region, country, status").eq("id", asked).eq("status", "approved").maybeSingle() : null,
  ]);
  const gym = (elsewhere?.data ? { ...elsewhere.data, has_location: false } : other ? null : mine) as Gym | null;
  const found = gym
    ? await rpc<NearPerson[]>(supabase, "people_near", { p_gym: gym.id }).then(
        (people) => ({ people, error: null }),
        (e) => ({ people: [] as NearPerson[], error: e instanceof AppError ? e.message : "Couldn’t load this. Try again." }),
      )
    : null;
  const groups = gym && found
    ? [
        { title: `At ${gym.name}`, people: found.people.filter((p) => p.match === "gym") },
        { title: `Elsewhere in ${gym.city}`, people: found.people.filter((p) => p.match === "city") },
        { title: "Within 25 miles", people: found.people.filter((p) => p.match === "near") },
      ].filter((g) => g.people.length)
    : [];

  return (
    <>
      <PageBar title="SBL near me" back={<BackButton fallback="/community/people" />} />
      {mine && me.profile_visibility === "public" ? (
        <NearListing initial={listed ? (listed.show_gym ? "gym" : "city") : null} gym={mine.name} city={mine.city} />
      ) : (
        <section className="glass mb-6 rounded-[var(--radius-panel)] p-4" aria-label="Your listing">
          <p className="font-semibold">You’re not shown here</p>
          <p className="mt-1 text-sm text-fg-2">
            {!me.primary_gym
              ? "To be found, add your gym first."
              : !mine
                ? "Your gym is waiting for review. You can turn this on once it’s approved."
                : "Only public profiles can be listed. Yours isn’t public."}
          </p>
          {me.primary_gym && !mine ? null : (
            <Button asChild size="sm" variant="secondary" className="mt-3">
              <Link href={me.primary_gym ? "/settings" : "/settings?tab=training"}>{me.primary_gym ? "Open Settings" : "Add your gym"}</Link>
            </Button>
          )}
        </section>
      )}
      <GymSwitch key={gym?.id ?? "none"} gym={gym} />
      {found?.error ? <p className="px-1 text-danger" role="alert">{found.error}</p> : null}
      {groups.map((g) => (
        <section key={g.title} className="mb-7">
          <SectionTitle>{g.title}</SectionTitle>
          <PeopleList key={gym!.id} people={g.people} />
        </section>
      ))}
      {gym && found && !found.error && !groups.length ? <EmptyState title="Nobody here yet" body={mine?.id === gym.id && !listed ? "Turn on “Show me here” to be the first." : "People appear once they turn on “Show me here”."} /> : null}
    </>
  );
}
