import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { InviteFriends } from "@/app/(app)/friends/invite-friends";
import { SuggestedPeople } from "@/components/community/suggested-people";
import { Button } from "@/components/ui/button";
import { ShareButton } from "@/components/share-button";
import { communityEnabled } from "@/lib/community/flag";
import type { PersonCard } from "@/lib/community/people";
import { getMyProfile, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/env";
import { finishOnboarding } from "../actions";
import { Steps } from "../steps";

export const metadata: Metadata = { title: "Invite friends" };

/** Nobody to suggest, or it couldn't load: the step is just the invite. */
async function suggestions(): Promise<PersonCard[]> {
  return rpc<PersonCard[]>(await createClient(), "suggested_people", { p_limit: 5 }).catch(() => []);
}

export default async function OnboardingInvitePage() {
  if (communityEnabled()) {
    const profile = await getMyProfile();
    if (!profile?.username) redirect("/onboarding");
    return (
      <>
        <Steps current={3} />
        <h1 className="mb-7 text-[32px] font-bold leading-tight tracking-[-0.03em]">Find your people</h1>
        <SuggestedPeople people={await suggestions()} className="mb-7" />
        <div className="space-y-3">
          <InviteFriends />
          <Button asChild variant="secondary" size="lg" block>
            <Link href="/groups/new">Create a group</Link>
          </Button>
          <form action={finishOnboarding}>
            <Button type="submit" variant="ghost" size="lg" block>
              Done, take me to Training
            </Button>
          </form>
        </div>
      </>
    );
  }
  return (
    <>
      <Steps current={3} />
      <h1 className="text-[32px] font-bold tracking-[-0.03em] leading-tight">Bring your training partners</h1>
      <p className="mt-1 mb-7 text-fg-2">
        Leaderboards get interesting with people you know. Send them SBLift, then add them as friends or start a group.
      </p>
      <div className="space-y-3">
        <ShareButton
          url={`${SITE_URL}/signup`}
          title="SBLift"
          text="I’m logging my lifts on SBLift. Join me and let’s train together."
          label="Share SBLift"
          event="invite_shared"
        />
        <Button asChild variant="secondary" size="lg" block>
          <Link href="/groups/new">Create a group</Link>
        </Button>
        <form action={finishOnboarding}>
          <Button type="submit" variant="ghost" size="lg" block>
            Done, take me to Training
          </Button>
        </form>
      </div>
    </>
  );
}
