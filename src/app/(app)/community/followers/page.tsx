import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageBar } from "@/components/community/post-card";
import { PeopleList } from "@/components/community/person-row";
import { BackButton } from "@/components/nav/back-button";
import { Button } from "@/components/ui/button";
import { EmptyState, TabLinks } from "@/components/ui/misc";
import { communityEnabled } from "@/lib/community/flag";
import { FOLLOW_PAGE, type FollowList, type PersonCard } from "@/lib/community/people";
import { requireProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Followers" };

/** Your followers and who you follow. Only ever yours: nobody can open someone else's. */
export default async function FollowersPage({ searchParams }: { searchParams: Promise<{ list?: string; page?: string }> }) {
  if (!communityEnabled()) notFound();
  const sp = await searchParams;
  const me = await requireProfile();
  const list: FollowList = sp.list === "following" ? "following" : "followers";
  const page = Math.min(1000, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const people = await rpc<PersonCard[]>(await createClient(), "my_follow_list", { p_list: list, p_limit: FOLLOW_PAGE, p_offset: (page - 1) * FOLLOW_PAGE });
  const href = (n: number) => `/community/followers?${new URLSearchParams({ list, page: String(n) })}`;
  return (
    <>
      <PageBar title={`@${me.username}`} back={<BackButton fallback={`/u/${me.username}`} />} />
      <TabLinks
        className="mb-5"
        items={[
          { href: "/community/followers", label: "Followers", active: list === "followers" },
          { href: "/community/followers?list=following", label: "Following", active: list === "following" },
        ]}
      />
      {list === "followers" && me.profile_visibility !== "public" ? (
        <p className="mb-4 px-1 text-sm text-fg-2">Your profile isn’t public, so nobody new can follow you and these people only see what everyone sees.</p>
      ) : null}
      {people.length ? (
        <PeopleList key={`${list}${page}`} people={people} removable={list === "followers"} />
      ) : (
        <EmptyState
          title={page > 1 ? "That’s everyone" : list === "followers" ? "No followers yet" : "You’re not following anyone yet"}
          action={
            list === "following" && page === 1 ? (
              <Button asChild>
                <Link href="/community/people">Find people</Link>
              </Button>
            ) : undefined
          }
        />
      )}
      {page > 1 || people.length === FOLLOW_PAGE ? (
        <div className="mt-4 flex justify-between gap-3">
          {page > 1 ? <Button asChild variant="secondary"><Link href={href(page - 1)}>Newer</Link></Button> : <span />}
          {people.length === FOLLOW_PAGE ? <Button asChild variant="secondary"><Link href={href(page + 1)}>Older</Link></Button> : null}
        </div>
      ) : null}
    </>
  );
}
