"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChartNoAxesColumn, Dumbbell, House, MessagesSquare, Trophy, User, Users } from "lucide-react";
import { PushKeeper } from "@/components/community/message-notifications";
import { Avatar } from "@/components/ui/avatar";
import { AmbientBackground } from "@/components/ui/glass";
import { cn } from "@/lib/cn";
import { Logo } from "./logo";
import { KeyboardFix } from "./keyboard-fix";
import { MessagesLink } from "./messages-link";
import { LiveActivityKeeper } from "./live-activity-keeper";
import { NavSpeed } from "./nav-speed";
import { NavHistory } from "./nav-history";
import { NativeOpenHandler } from "./native-open-handler";
import { OfflineBanner } from "./offline-banner";
import { SessionPill } from "./session-pill";
import { useCurrentSession, type CurrentSession } from "@/lib/current-session";
import { UploadProvider } from "@/components/recordings/upload-manager";

type Props = { username: string; userId: string; displayName: string | null; avatarPath: string | null; unread: number; unreadChats?: number; stamp: string; recordings?: boolean; session?: CurrentSession | null; community?: boolean; push?: boolean; look?: boolean; children: React.ReactNode };

// Home | Training | Boards | Friends. Home (the Progress page at /progress, the default landing
// page) is the emphasized tab. Competition is one tab, Boards, which
// also holds Groups and the competitive Submit Lift flow (/lift). Profile is the
// header avatar on phones (sidebar on desktop); notifications and friends'
// activity sit behind the bell.
const TABS = [
  { href: "/progress", label: "Home", icon: House, match: ["/progress", "/home"], primary: true },
  { href: "/training", label: "Training", icon: Dumbbell, match: ["/training"] },
  { href: "/leaderboards", label: "Leaderboards", short: "Boards", icon: Trophy, match: ["/leaderboards", "/groups", "/lift"] },
  { href: "/friends", label: "Friends", icon: Users, match: ["/friends"] },
];
const PROFILE = { href: "/profile", label: "Profile", icon: User, match: ["/profile", "/u/", "/settings", "/lifts"] };
type Tab = { href: string; label: string; short?: string; icon: typeof House; match: string[]; primary?: boolean };

// With Community on (COMMUNITY_ENABLED=1): Train · Progress · Community · Profile. Friends, Groups and Boards
// live under Community; their URLs don't change. With it off, TABS above is used unchanged.
function communityTabs(profileHref: string): Tab[] {
  return [
    { href: "/training", label: "Train", icon: Dumbbell, match: ["/training"] },
    { href: "/progress", label: "Progress", icon: ChartNoAxesColumn, match: ["/progress", "/home"] },
    { href: "/community", label: "Community", icon: MessagesSquare, match: ["/community", "/friends", "/groups", "/leaderboards", "/lift"] },
    { href: profileHref, label: "Profile", icon: User, match: [profileHref, "/profile", "/settings", "/lifts", "/photos"] }, // yours only, not every /u/…
  ];
}

// The redesign without Community: the same bar, with Boards and Friends in Community's place.
function lookTabs(profileHref: string): Tab[] {
  const [train, progress, , profile] = communityTabs(profileHref);
  return [
    train,
    progress,
    { href: "/leaderboards", label: "Boards", icon: Trophy, match: ["/leaderboards", "/groups", "/lift"] },
    { href: "/friends", label: "Friends", icon: Users, match: ["/friends"] },
    profile,
  ];
}

function isActive(pathname: string, match: string[]) {
  return match.some((m) => pathname === m || pathname.startsWith(m.endsWith("/") ? m : `${m}/`));
}

export function AppShell({ username, userId, displayName, avatarPath, unread, unreadChats = 0, stamp, recordings = false, session = null, community = false, push = false, look = community, children }: Props) {
  const pathname = usePathname();
  // Room under the page for the floating current-session pill (shown everywhere but the workout itself).
  const pill = Boolean(useCurrentSession()) && pathname !== "/training";
  // Straight to your profile page (/profile would redirect there: one extra round trip on every visit).
  const profileHref = `/u/${encodeURIComponent(username)}`;
  const tabs: Tab[] = community ? communityTabs(profileHref) : look ? lookTabs(profileHref) : TABS;
  const sidebar: Tab[] = look ? tabs : [...TABS, PROFILE];

  return (
    <div className="relative isolate min-h-dvh md:grid md:grid-cols-[216px_1fr]">
      <AmbientBackground />
      <KeyboardFix />
      <NavHistory />
      <LiveActivityKeeper />
      <NativeOpenHandler />
      {push ? <PushKeeper userId={userId} /> : null}
      <NavSpeed userId={userId} stamp={stamp} tabs={community ? ["/progress", "/training", "/community", profileHref] : ["/progress", "/training", "/leaderboards", "/friends", profileHref]} />

      {/* Desktop: compact frosted sidebar */}
      <aside className="hidden md:flex sticky top-0 h-dvh flex-col border-r border-white/[0.06] bg-white/[0.015] px-3.5 py-6">
        <div className="mb-8 flex items-center justify-between pl-2">
          <Link href="/progress" aria-label="SBLift home">
            <Logo />
          </Link>
          <div className="flex">
            {community ? <MessagesLink unread={unreadChats} active={isActive(pathname, ["/community/messages"])} /> : null}
            <BellLink unread={unread} active={isActive(pathname, ["/notifications", "/activity"])} />
          </div>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {sidebar.map((t) => {
            const active = isActive(pathname, t.match);
            return (
              <Link
                key={t.href}
                href={t === PROFILE ? profileHref : t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[15px] font-medium transition-colors",
                  active ? "bg-accent/[0.1] text-accent" : "text-fg-2 hover:bg-white/[0.04] hover:text-fg",
                )}
              >
                <t.icon size={18} strokeWidth={active ? 2.2 : 1.9} />
                {t.label}
              </Link>
            );
          })}
        </nav>
        <p className="mt-auto px-3 text-sm text-fg-3 truncate">@{username}</p>
      </aside>

      <div className="min-w-0">
        <OfflineBanner />
        {/* Phones: logo, notifications and your profile, on every page. */}
        <header className="shell-header mx-auto flex w-full max-w-[600px] items-center justify-between px-4 pt-safe md:hidden">
          <Link href="/progress" aria-label="SBLift home" className="py-3">
            <Logo />
          </Link>
          <div className="flex items-center gap-1">
            {community ? <MessagesLink unread={unreadChats} active={isActive(pathname, ["/community/messages"])} /> : null}
            <BellLink unread={unread} active={isActive(pathname, ["/notifications", "/activity"])} />
            {/* With the redesign on, your picture is the Profile tab instead. */}
            {look ? null : <Link
              href={profileHref}
              aria-label="Your profile"
              aria-current={isActive(pathname, PROFILE.match) ? "page" : undefined}
              className={cn("rounded-full p-0.5 ring-2", isActive(pathname, PROFILE.match) ? "ring-pearl/80" : "ring-transparent")}
            >
              <Avatar name={displayName || username} seed={userId} path={avatarPath} size={34} />
            </Link>}
          </div>
        </header>
        <main className={cn("mx-auto w-full max-w-[600px] px-4 md:pb-16 md:pt-10", pill ? "pb-[calc(var(--nav-height)+var(--safe-bottom)+100px)] md:pb-24" : "pb-nav")}>
          <UploadProvider enabled={recordings}>{children}</UploadProvider>
        </main>
      </div>

      <SessionPill server={session} />

      {look ? (
        // Mobile, redesign on: a docked bar. The current tab's icon sits on an icy pill.
        <nav aria-label="Main" className="mobile-tabs fixed inset-x-0 bottom-0 z-40 bg-surface pb-[var(--safe-bottom)] shadow-[0_-12px_28px_-16px_rgba(8,62,94,0.45)] md:hidden">
          <ul className="mx-auto grid h-[60px] max-w-[600px] auto-cols-fr grid-flow-col">
            {tabs.map((t) => {
              const active = isActive(pathname, t.match);
              return (
                <li key={t.href} className="flex">
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors", active ? "font-semibold text-fg" : "font-medium text-fg-3")}
                  >
                    <span className={cn("flex h-7 w-14 items-center justify-center rounded-[14px] transition-colors", active && t.href !== profileHref && "bg-accent-fill text-accent-ink")}>
                      {t.href === profileHref ? (
                        <Avatar name={displayName || username} seed={userId} path={avatarPath} size={24} className={active ? "ring-2 ring-fg ring-offset-2 ring-offset-surface" : undefined} />
                      ) : (
                        <t.icon size={22} strokeWidth={active ? 2.3 : 1.8} aria-hidden />
                      )}
                    </span>
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : (
      /* Mobile: floating frosted tab bar */
      <nav
        aria-label="Main"
        className="mobile-tabs md:hidden fixed inset-x-3 z-40"
        style={{ bottom: "calc(10px + var(--safe-bottom))" }}
      >
        <ul className="glass grid h-[var(--nav-height)] grid-cols-4 rounded-[26px] px-1">
          {tabs.map((t) => {
            const active = isActive(pathname, t.match);
            return (
              <li key={t.href} className="flex">
                <Link
                  href={t.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={t.label}
                  className={cn(
                    "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                    active ? "text-fg" : "text-fg-3",
                  )}
                >
                  {t.primary ? (
                    // Home stands out with a soft pill behind its icon: bright only when it's the active tab,
                    // faint otherwise, so it never looks selected while you're on another tab.
                    <span
                      className={cn(
                        "flex h-8 w-12 items-center justify-center rounded-full transition-colors",
                        active ? "pearl text-accent-ink" : "bg-white/[0.05] text-fg-3",
                      )}
                    >
                      <t.icon size={20} strokeWidth={active ? 2.3 : 2} />
                    </span>
                  ) : (
                    // Same height as Training's pill, so every label sits on one line.
                    <span className="flex h-8 items-center">
                      <t.icon size={21} strokeWidth={active ? 2.2 : 1.8} />
                    </span>
                  )}
                  <span className={cn("flex items-center gap-1", t.primary && active && "font-semibold")}>{t.short ?? t.label}</span>
                  <span aria-hidden className={cn("h-1 w-1 rounded-full", active && !t.primary ? "bg-accent" : "bg-transparent")} />

                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      )}
    </div>
  );
}

export function BellLink({ unread, active = false }: { unread: number; active?: boolean }) {
  return (
    <Link
      href="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/[0.06] hover:text-fg",
        active ? "bg-white/[0.07] text-fg" : "text-fg-2",
      )}
    >
      <Bell size={20} strokeWidth={1.9} />
      {unread > 0 ? (
        <span className="pearl absolute -top-0.5 -right-0.5 h-[18px] min-w-[18px] rounded-full px-1 text-center text-[11px] font-bold leading-[18px] tabular">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
