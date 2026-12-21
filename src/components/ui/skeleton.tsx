"use client";

import { usePathname } from "next/navigation";
import { Bell, ChevronRight, Dumbbell, House, Trophy, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { Logo } from "@/components/nav/logo";
import { AmbientBackground } from "./glass";

/**
 * Loading placeholders shaped like the page that's coming, so the layout doesn't jump when it arrives.
 * One soft sweep across all of them (globals.css `.skeleton`), still for reduced motion. Hidden from
 * screen readers: the container says "Loading".
 */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn("skeleton block rounded-[8px]", className)} />;
}

/** Big page title, with an optional subtitle line. */
function Title({ sub = true, w = "w-44" }: { sub?: boolean; w?: string }) {
  return (
    <div className="mb-7 pt-2">
      <Bone className={cn("h-[34px] rounded-[10px]", w)} />
      {sub ? <Bone className="mt-2.5 h-4 w-60 max-w-[80%]" /> : null}
    </div>
  );
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("glass rounded-[var(--radius-panel)]", className)}>{children}</div>;
}

/** A list in a card: rows of a name and a detail line, an optional avatar, and a chevron or value. */
function Rows({ n, avatar = false, trailing = "chevron", flush = false }: { n: number; avatar?: boolean; flush?: boolean; trailing?: "chevron" | "value" | "none" }) {
  return (
    <Card className={cn("divide-y divide-white/[0.05]", flush && "flush")}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          {avatar ? <Bone className="h-9 w-9 shrink-0 rounded-full" /> : null}
          <div className="min-w-0 flex-1">
            <Bone className={cn("h-4", ["w-40", "w-32", "w-48", "w-36", "w-28", "w-44", "w-32"][i % 7])} />
            <Bone className="mt-2 h-3 w-20" />
          </div>
          {trailing === "chevron" ? <ChevronRight aria-hidden size={18} className="shrink-0 text-fg-3 opacity-40" /> : trailing === "value" ? <Bone className="h-4 w-12" /> : null}
        </div>
      ))}
    </Card>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-8">
      <Bone className="mb-3 ml-1 h-[18px] w-28" />
      {children}
    </div>
  );
}

/** Train and Progress with Community on: the icy header, then the sheet. */
function FieldSkeleton({ chart = false }: { chart?: boolean }) {
  return (
    <div className="hidden comm:block">
      <div className="field">
        <Bone className="mt-3 h-5 w-32" />
        <Bone className="mt-4 h-[68px] w-56 rounded-[14px]" />
        <Bone className={cn("mt-6 w-full rounded-[15px]", chart ? "h-[230px]" : "h-[68px]")} />
      </div>
      <div className="sheet">
        <Bone className="h-14 w-full rounded-[18px]" />
        <div className="mt-5">
          <Rows n={5} flush />
        </div>
      </div>
    </div>
  );
}

export function TrainingSkeleton() {
  return (
    <>
      <FieldSkeleton />
      <div className="comm:hidden">
      <div className="mb-5 pt-2">
        <Bone className="h-[34px] w-48 rounded-[10px]" />
        <Bone className="mt-2.5 h-4 w-36" />
        <div className="mt-3 flex gap-4">
          <Bone className="h-4 w-20" />
          <Bone className="h-4 w-20" />
          <Bone className="h-4 w-24" />
        </div>
      </div>
      <div className="mb-6 flex gap-2">
        <Bone className="h-10 w-28 rounded-full" />
        <Bone className="h-10 w-20 rounded-full" />
      </div>
      <div className="mb-3 flex items-center justify-between px-1">
        <Bone className="h-5 w-20" />
        <Bone className="h-9 w-20 rounded-[12px]" />
      </div>
      <Rows n={6} />
      <Bone className="mt-4 h-14 w-full rounded-[16px]" />
      </div>
    </>
  );
}

export function ProgressSkeleton() {
  return (
    <>
      <FieldSkeleton chart />
      <div className="comm:hidden">
      <Title sub={false} w="w-44" />
      {/* Next workout */}
      <Card className="-mt-4 flex items-center gap-3 px-4 py-3">
        <Bone className="size-10 rounded-full" />
        <div className="flex-1">
          <Bone className="h-3 w-16" />
          <Bone className="mt-2 h-4 w-28" />
        </div>
      </Card>
      <Bone className="mt-4 ml-1 h-3 w-28" />
      <Bone className="mb-3 ml-1 mt-7 h-[18px] w-32" />
      <div className="grid grid-cols-4 gap-2 px-1">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Bone className="h-3 w-12" />
            <Bone className="mt-2 h-6 w-8" />
          </div>
        ))}
      </div>
      {/* Weekly volume, sets per week, consistency (no boxes) */}
      {["h-[300px]", "h-[130px]", "h-[190px]"].map((h) => (
        <div key={h} className="mt-7 px-1">
          <Bone className="h-5 w-32" />
          <Bone className={cn("mt-3 w-full rounded-[10px]", h)} />
        </div>
      ))}
      <Card className="mt-7 p-4">
        <Bone className="h-5 w-32" />
        <Bone className="mt-3 h-[200px] w-full rounded-[10px]" />
      </Card>
      <Section>
        <Card className="p-4">
          <Bone className="h-4 w-40" />
          <Bone className="mt-4 h-40 w-full rounded-[12px]" />
        </Card>
      </Section>
      </div>
    </>
  );
}

export function BoardsSkeleton() {
  return (
    <>
      <Title sub={false} w="w-52" />
      <Bone className="mb-4 -mt-3 ml-auto h-10 w-40 rounded-[12px]" />
      <Bone className="h-12 w-full rounded-[16px]" />
      <div className="mt-3 flex gap-2">
        <Bone className="h-11 flex-1 rounded-[12px]" />
        <Bone className="h-11 w-36 rounded-full" />
      </div>
      <Bone className="mt-3 mb-4 h-9 w-24 rounded-full" />
      <Rows n={6} avatar trailing="value" />
    </>
  );
}

export function FriendsSkeleton() {
  return (
    <>
      <Title w="w-32" />
      <Card className="space-y-3 p-5">
        <Bone className="h-12 w-full rounded-[14px]" />
        <Bone className="h-12 w-full rounded-[12px]" />
      </Card>
      <div className="mt-3">
        <Rows n={1} />
      </div>
      <Section>
        <Rows n={4} avatar trailing="none" />
      </Section>
    </>
  );
}

export function ProfileSkeleton() {
  return (
    <>
      <Card className="flex items-center gap-4 p-5">
        <Bone className="h-[72px] w-[72px] shrink-0 rounded-full" />
        <div className="flex-1">
          <Bone className="h-7 w-40" />
          <Bone className="mt-2 h-4 w-28" />
          <Bone className="mt-2 h-3.5 w-16" />
        </div>
      </Card>
      <Section>
        <Rows n={3} trailing="value" />
      </Section>
    </>
  );
}

export function NotificationsSkeleton() {
  return (
    <>
      <Bone className="mb-4 mt-2 h-12 w-full rounded-[16px]" />
      <Rows n={5} avatar trailing="none" />
    </>
  );
}

/** Exercise, lift, session, group and other detail pages: Back, a title, a card, a list. */
export function DetailSkeleton() {
  return (
    <>
      <Bone className="mb-4 h-5 w-16" />
      <Title w="w-64" />
      <Card className="p-5">
        <Bone className="h-5 w-48" />
        <Bone className="mt-3 h-4 w-full" />
        <Bone className="mt-2 h-4 w-3/4" />
      </Card>
      <Section>
        <Rows n={3} />
      </Section>
    </>
  );
}

export function ListPageSkeleton() {
  return (
    <>
      <Title />
      <Rows n={6} />
    </>
  );
}

function CommunitySkeleton() {
  return (
    <>
      <Bone className="mb-3 mt-2 h-8 w-56 rounded-[10px]" />
      <Bone className="mb-5 h-5 w-64 rounded-[8px]" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass space-y-3 rounded-[var(--radius-panel)] p-4">
            <div className="flex items-center gap-3">
              <Bone className="h-10 w-10 rounded-full" />
              <Bone className="h-4 w-40 rounded-[6px]" />
            </div>
            <Bone className="h-4 w-full rounded-[6px]" />
            <Bone className="h-4 w-3/5 rounded-[6px]" />
          </div>
        ))}
      </div>
    </>
  );
}

/** The skeleton for a path: the tab pages have their own shapes; deeper pages share one. */
export function skeletonFor(pathname: string) {
  const at = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (pathname === "/training") return <TrainingSkeleton />;
  if (pathname === "/home") return <ProgressSkeleton />;
  if (at("/progress")) return <ProgressSkeleton />;
  if (pathname === "/leaderboards") return <BoardsSkeleton />;
  if (pathname === "/friends") return <FriendsSkeleton />;
  if (pathname === "/notifications" || pathname === "/activity") return <NotificationsSkeleton />;
  if (/^\/u\/[^/]+$/.test(pathname) || pathname === "/profile") return <ProfileSkeleton />;
  if (pathname === "/community") return <CommunitySkeleton />;
  if (["/training/sessions", "/training/exercises", "/groups", "/lifts", "/settings"].includes(pathname)) return <ListPageSkeleton />;
  return <DetailSkeleton />;
}

/** In-app navigation (inside the app shell): the coming page's shape. */
export function PageSkeleton() {
  const pathname = usePathname();
  return (
    <div aria-busy="true" aria-label="Loading" className="pt-2 comm:has-[.field]:pt-0">
      {skeletonFor(pathname)}
    </div>
  );
}

// The tab bar as it looks with nothing selected yet (same icons and labels as nav/app-shell.tsx).
const TAB_ICONS = [
  [House, "Home"],
  [Dumbbell, "Training"],
  [Trophy, "Boards"],
  [Users, "Friends"],
] as const;

/** Startup (app/loading.tsx): the app shell (header, tab bar, desktop sidebar) around the coming page's shape. */
export function ShellSkeleton({ pathname }: { pathname: string }) {
  return (
    <div aria-busy="true" aria-label="Loading SBLift" className="relative isolate min-h-dvh md:grid md:grid-cols-[216px_1fr]">
      <AmbientBackground />
      {/* Desktop sidebar */}
      <aside aria-hidden className="hidden md:flex sticky top-0 h-dvh flex-col gap-2 border-r border-white/[0.06] bg-white/[0.015] px-3.5 py-6">
        <div className="mb-6 pl-2">
          <Logo />
        </div>
        {Array.from({ length: 5 }, (_, i) => (
          <Bone key={i} className="h-10 w-full rounded-[12px]" />
        ))}
      </aside>
      <div className="min-w-0">
        <header aria-hidden className="shell-header mx-auto flex w-full max-w-[600px] items-center justify-between px-4 pt-safe md:hidden">
          <span className="py-3">
            <Logo />
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-flex h-10 w-10 items-center justify-center text-fg-2">
              <Bell size={20} strokeWidth={1.9} />
            </span>
            <Bone className="h-[34px] w-[34px] rounded-full" />
          </span>
        </header>
        <div className="mx-auto w-full max-w-[600px] px-4 pb-nav md:pb-16 md:pt-10">{skeletonFor(pathname)}</div>
      </div>
      {/* Phone tab bar */}
      <div aria-hidden className="startup-tabs md:hidden fixed inset-x-3 z-40" style={{ bottom: "calc(10px + var(--safe-bottom))" }}>
        <div className="glass grid h-[var(--nav-height)] grid-cols-4 items-center justify-items-center rounded-[26px] px-1">
          {TAB_ICONS.map(([Icon, label]) => (
            <span key={label} className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-fg-3">
              <span className="flex h-8 items-center">
                <Icon size={21} strokeWidth={1.8} />
              </span>
              {label}
              <span className="h-1 w-1" />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
