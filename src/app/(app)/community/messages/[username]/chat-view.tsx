"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { DropdownMenu } from "radix-ui";
import { ArrowUp, MoreHorizontal } from "lucide-react";
import { blockUser } from "@/app/(app)/social-actions";
import { BackButton } from "@/components/nav/back-button";
import { MESSAGES_READ } from "@/components/nav/messages-link";
import { ReportButton } from "@/components/report-button";
import { VerifiedBadge } from "@/components/community/verified";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { menuContent, menuDanger, menuItem } from "@/components/ui/menu-styles";
import { cn } from "@/lib/cn";
import { MESSAGE_MAX, MESSAGES_PAGE, mergeNewest, mergeOlder, startsNewStretch, type Message, type Thread } from "@/lib/community/messages";
import { usePoll } from "@/lib/community/use-poll";
import { formatDate } from "@/lib/dates";
import { acceptChat, clearChat, declineChat, markChatRead, sendMessage, unsendMessage } from "../actions";

/** On its way, or it didn't arrive (`error`). It keeps its client id, so trying again can't send it twice. */
type Outgoing = { clientId: string; body: string; at: string; error?: string };

export function ChatView({ initial, tz }: { initial: Thread; tz: string }) {
  const router = useRouter();
  const [thread, setThread] = useState(initial);
  const [older, setOlder] = useState(initial.messages.length === MESSAGES_PAGE);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [draft, setDraft] = useState("");
  const [reporting, setReporting] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [dialog, ask] = useConfirm();
  const { person, chat, messages, friends } = thread;
  const name = person.display_name || person.username;
  const changes = useRef(0); // a fetch that began before something changed here is out of date

  const load = useCallback(async () => {
    const mine = changes.current;
    const r = await fetch(`/community/messages/data?with=${person.id}`, { cache: "no-store" });
    if (r.status === 404) {
      // Blocked, or the account is gone: the words go too, not only the field.
      setThread((t) => ({ ...t, chat: null, messages: [] }));
      setOutgoing([]);
      setOlder(false);
      return setGone(true);
    }
    if (!r.ok || mine !== changes.current) return;
    const next = (await r.json()) as Thread;
    if (mine !== changes.current) return;
    setGone(false);
    setThread((t) => ({ ...next, messages: mergeNewest(t.messages, next.messages) }));
    const arrived = new Set(next.messages.map((m) => m.client_id));
    setOutgoing((o) => (o.some((m) => arrived.has(m.clientId)) ? o.filter((m) => !arrived.has(m.clientId)) : o));
  }, [person.id]);
  usePoll(load, 5_000);

  // Read as soon as it's on screen; the badge in the header follows.
  const unread = chat?.unread ?? 0;
  const chatId = chat?.id;
  const newestAt = messages.at(-1)?.created_at;
  useEffect(() => {
    if (!chatId || !unread || document.visibilityState !== "visible") return;
    void markChatRead(chatId).then((r) => r.ok && window.dispatchEvent(new Event(MESSAGES_READ)));
  }, [chatId, unread, newestAt]);

  // The chat is a pane of its own that fills what the keyboard leaves free, and only its messages scroll.
  const pane = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const toEnd = () => {
    if (list.current && atEnd.current) list.current.scrollTop = list.current.scrollHeight;
  };
  const count = messages.length + outgoing.length;
  useLayoutEffect(toEnd, [count, newestAt, reporting]);
  useEffect(() => {
    const vv = window.visualViewport;
    const el = pane.current;
    if (!vv || !el) return;
    const fit = () => {
      // iOS lays the keyboard over the page and slides the page under it: follow what's actually visible.
      el.style.setProperty("--pane-top", `${vv.offsetTop}px`);
      el.style.setProperty("--pane-height", `${vv.height}px`);
      el.toggleAttribute("data-keyboard", document.documentElement.clientHeight - vv.height > 120);
      toEnd();
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, []);

  const deliver = async (m: Outgoing) => {
    setOutgoing((o) => [...o.filter((x) => x.clientId !== m.clientId), { ...m, error: undefined }]);
    const r = await sendMessage(person.id, m.clientId, m.body).catch(() => ({ ok: false as const, error: "Not sent. Check your connection." }));
    if (!r.ok) return setOutgoing((o) => o.map((x) => (x.clientId === m.clientId ? { ...x, error: r.error } : x)));
    changes.current++;
    setThread((t) => (t.messages.some((x) => x.id === r.data.id) ? t : { ...t, messages: [...t.messages, { id: r.data.id, body: m.body, mine: true, created_at: r.data.created_at, client_id: m.clientId }] }));
    setOutgoing((o) => o.filter((x) => x.clientId !== m.clientId));
    void load().catch(() => {});
  };
  const send = () => {
    const body = draft.trim();
    if (!body) return;
    atEnd.current = true;
    field.current?.focus();
    setDraft("");
    void deliver({ clientId: crypto.randomUUID(), body, at: new Date().toISOString() });
  };
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, then: () => void) => {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Something went wrong.");
      changes.current++;
      then();
    });
  };
  const leave = () => {
    window.dispatchEvent(new Event(MESSAGES_READ));
    router.replace("/community/messages");
  };
  const block = async () => {
    if (!(await ask({ title: `Block @${person.username}?`, body: "You won’t see each other’s lifts, profiles, posts or messages. You can unblock them from Friends.", confirm: "Block", danger: true }))) return;
    act(() => blockUser(person.id), leave);
  };
  const loadOlder = () =>
    start(async () => {
      const before = list.current?.scrollHeight ?? 0;
      const r = await fetch(`/community/messages/data?with=${person.id}&before=${encodeURIComponent(messages[0].created_at)}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return setError("Couldn’t load earlier messages. Try again.");
      const page = (await r.json()) as Thread;
      atEnd.current = false;
      setThread((t) => ({ ...t, messages: mergeOlder(t.messages, page.messages) }));
      setOlder(page.messages.length === MESSAGES_PAGE);
      // Keep the message they were reading where it was.
      requestAnimationFrame(() => {
        if (list.current) list.current.scrollTop += list.current.scrollHeight - before;
      });
    });

  const theirRequest = chat?.status === "pending" && !chat.mine;
  const waiting = !friends && chat?.status === "pending" && chat.mine && messages.length + outgoing.length > 0;
  const first = !friends && !chat;

  return (
    // Phones: over the page, above the tab bar (which steps aside for the keyboard). Desktop: in the page.
    <div
      ref={pane}
      data-testid="chat-pane"
      className="bottom-action flex flex-col max-md:fixed max-md:inset-x-0 max-md:top-[var(--pane-top,0px)] max-md:z-30 max-md:h-[var(--pane-height,100dvh)] max-md:bg-[image:var(--page)] max-md:pb-[calc(60px+var(--safe-bottom)+10px)] max-md:pt-safe max-md:data-[keyboard]:pb-2 md:h-[calc(100dvh-104px)]"
    >
      {dialog}
      <header className="mx-auto grid min-h-12 w-full max-w-[600px] shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 px-4 py-1">
        <div className="[&>a]:mb-0">
          <BackButton fallback="/community/messages" />
        </div>
        <h1 className="min-w-0">
          <Link href={`/u/${person.username}`} className="flex min-h-11 items-center gap-2">
            <Avatar name={name} seed={person.id} path={person.avatar_path} size={30} />
            <span className="truncate text-[17px] font-semibold tracking-[-0.01em]">{name}</span>
            <VerifiedBadge id={person.id} />
          </Link>
        </h1>
        <div className="flex justify-end">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger disabled={pending} aria-label="Chat options" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-2 hover:bg-white/[0.07] hover:text-fg">
              <MoreHorizontal size={19} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
                {chat && messages.length ? (
                  <DropdownMenu.Item
                    className={menuItem}
                    onSelect={async () => {
                      if (await ask({ title: "Delete this chat?", body: `It’s removed for you. ${name} keeps their copy.`, confirm: "Delete chat", danger: true })) act(() => clearChat(chat.id), leave);
                    }}
                  >
                    Delete chat
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item className={menuDanger} onSelect={() => void block()}>
                  Block
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
      <div className="mx-auto flex min-h-full w-full max-w-[600px] flex-col justify-end px-4 pb-3">
        {older ? (
          <Button size="sm" variant="ghost" className="mx-auto mb-3" disabled={pending} onClick={loadOlder}>
            Earlier messages
          </Button>
        ) : null}
        <ol aria-label="Messages" aria-live="polite" className="space-y-1">
          {messages.map((m, i) => (
            <li key={m.id} data-testid="message">
              {startsNewStretch(messages[i - 1]?.created_at, m.created_at) ? (
                <p className="pb-2 pt-4 text-center text-xs text-fg-3">{formatDate(m.created_at, tz, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
              ) : null}
              <Bubble
                m={m}
                onUnsend={async () => {
                  if (!(await ask({ title: "Unsend this message?", body: "It’s removed for both of you. They may have already read it.", confirm: "Unsend", danger: true }))) return;
                  act(() => unsendMessage(m.id), () => setThread((t) => ({ ...t, messages: t.messages.map((x) => (x.id === m.id ? { ...x, body: null } : x)) })));
                }}
                onReport={() => setReporting(m.id)}
              />
              {reporting === m.id ? (
                <div className="py-2">
                  <ReportButton targetType="message" targetId={m.id} what="message" defaultOpen onClose={() => setReporting(null)} />
                </div>
              ) : null}
            </li>
          ))}
          {outgoing.map((o) => (
            <li key={o.clientId} className="flex flex-col items-end">
              <p className={cn(bubble, mineBubble, !o.error && "opacity-60")}>{o.body}</p>
              {o.error ? (
                <p className="mt-1 text-right text-[13px] text-danger" role="alert">
                  {o.error}{" "}
                  <button type="button" className="min-h-9 px-1 font-semibold underline underline-offset-2" onClick={() => void deliver(o)}>
                    Try again
                  </button>
                  <button
                    type="button"
                    className="min-h-9 px-1 font-semibold underline underline-offset-2"
                    onClick={() => {
                      setOutgoing((x) => x.filter((y) => y.clientId !== o.clientId));
                      setDraft((d) => d || o.body);
                    }}
                  >
                    Edit
                  </button>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {error ? <p className="mt-2 text-center text-sm text-danger" role="alert">{error}</p> : null}
      </div>
      </div>

      <div className="mx-auto w-full max-w-[600px] shrink-0 px-4">
      {gone ? (
        <p className="py-4 text-center text-sm text-fg-2" role="status">You can’t message this person anymore.</p>
      ) : theirRequest ? (
        <section className="glass rounded-[var(--radius-panel)] p-4" aria-label="Message request">
          <p className="text-[15px] font-semibold">@{person.username} wants to message you</p>
          <p className="mt-1 text-sm text-fg-2">If you decline, they can’t message you again. They aren’t told.</p>
          <div className="mt-3 flex gap-2 [&>*]:flex-1">
            <Button variant="secondary" disabled={pending} onClick={() => act(() => declineChat(chat.id), leave)}>
              Decline
            </Button>
            <Button disabled={pending} onClick={() => act(() => acceptChat(chat.id), () => setThread((t) => ({ ...t, chat: t.chat && { ...t.chat, status: "accepted" } })))}>
              Accept
            </Button>
          </div>
        </section>
      ) : waiting ? (
        <p className="py-4 text-center text-sm text-fg-2" role="status">
          Request sent. You can write again once @{person.username} accepts.
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {first ? <p className="mb-2 px-1 text-center text-sm text-fg-2">You aren’t friends, so this goes as a request. You can send one message until they accept.</p> : null}
          <div className="glass flex items-end gap-2 rounded-[26px] p-1.5 pl-4 has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-accent">
            <textarea
              ref={field}
              aria-label={`Message ${name}`}
              placeholder="Message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends with a real keyboard; on a phone it's a new line.
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
                e.preventDefault();
                send();
              }}
              maxLength={MESSAGE_MAX}
              rows={1}
              className="field-sizing-content max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 !border-0 !shadow-none placeholder:text-fg-3"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              className="shrink-0 rounded-full"
              disabled={!draft.trim()}
              // Keeps the keyboard up between messages.
              onMouseDown={(e) => e.preventDefault()}
            >
              <ArrowUp size={20} strokeWidth={2.4} />
            </Button>
          </div>
        </form>
      )}
      </div>
    </div>
  );
}

const bubble = "w-fit max-w-[80%] whitespace-pre-wrap break-words rounded-[20px] px-3.5 py-2 text-left text-[15px] leading-[1.4] [overflow-wrap:anywhere]";
const mineBubble = "bg-accent-fill text-accent-ink";

/** Tap a message for what you can do with it. */
function Bubble({ m, onUnsend, onReport }: { m: Message; onUnsend: () => void; onReport: () => void }) {
  if (m.body === null) return <p className={cn("w-fit px-3.5 py-1.5 text-sm text-fg-3", m.mine && "ml-auto")}>Message removed</p>;
  const body = m.body;
  return (
    <div className={cn("flex", m.mine && "justify-end")}>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className={cn(bubble, m.mine ? mineBubble : "bg-surface text-fg")}>
          <span className="sr-only">{m.mine ? "You: " : ""}</span>
          {body}
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align={m.mine ? "end" : "start"} sideOffset={4} className={menuContent}>
            <DropdownMenu.Item className={menuItem} onSelect={() => void navigator.clipboard?.writeText(body).catch(() => {})}>
              Copy
            </DropdownMenu.Item>
            {m.mine ? (
              <DropdownMenu.Item className={menuDanger} onSelect={onUnsend}>
                Unsend
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item className={menuDanger} onSelect={onReport}>
                Report
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
