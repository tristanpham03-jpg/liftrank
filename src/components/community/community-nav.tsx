import Link from "next/link";
import { Plus, Trophy, UserSearch, Users, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabLinks } from "@/components/ui/misc";
import type { FeedKind } from "@/lib/community/types";

/** Community's top row: Find people (a later milestone), Friends, Groups, Boards — then the feed switch. */
export function CommunityNav({ feed }: { feed: FeedKind }) {
  const links = [
    { href: "/friends", label: "Friends", icon: Users },
    { href: "/groups", label: "Groups", icon: UsersRound },
    { href: "/leaderboards", label: "Boards", icon: Trophy },
  ];
  return (
    <>
      <div className="mb-4 grid grid-cols-4 gap-2">
        <span
          aria-disabled
          title="Find people comes in a later milestone"
          className="glass-flat flex flex-col items-center gap-1 whitespace-nowrap rounded-[16px] px-1 py-2.5 text-[11px] font-medium text-fg-3 opacity-60"
        >
          <UserSearch size={19} aria-hidden />
          Find people
        </span>
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="glass-flat flex flex-col items-center gap-1 rounded-[16px] px-2 py-2.5 text-xs font-medium text-fg-2 hover:text-fg">
            <l.icon size={19} aria-hidden />
            {l.label}
          </Link>
        ))}
      </div>
      <div className="mb-5 flex items-center gap-3">
        <TabLinks
          className="flex-1"
          items={[
            { href: "/community?feed=following", label: "Following", active: feed === "following" },
            { href: "/community", label: "Community", active: feed === "community" },
          ]}
        />
        <Button asChild size="icon" aria-label="New post">
          <Link href="/community/new">
            <Plus size={20} />
          </Link>
        </Button>
      </div>
    </>
  );
}
