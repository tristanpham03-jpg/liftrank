"use client";

import { Bell, X } from "lucide-react";
import { Switch } from "radix-ui";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { keepPush, pushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push/browser";

type Props = { userId: string; pushKey: string };

function usePush({ userId, pushKey }: Props) {
  const [state, setState] = useState<PushState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    const look = () => void pushState(userId).then((s) => live && setState(s), () => live && setState("unsupported"));
    look();
    // Back from the phone's settings, where it may have been allowed or blocked.
    document.addEventListener("visibilitychange", look);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", look);
    };
  }, [userId]);
  const set = (on: boolean) =>
    start(async () => {
      setError(null);
      const r = await (on ? turnOnPush(userId, pushKey) : turnOffPush());
      setState(r.state);
      setError(r.error ?? null);
    });
  return { state, error, pending, set };
}

const INSTALL = "In Safari, tap Share, then Add to Home Screen. Open SBLift from there, sign in, and turn this on.";
const HELP: Partial<Record<PushState, string>> = {
  install: INSTALL,
  app: `Not available in this version of the app. To get them, open SBLift in Safari instead. ${INSTALL.replace("In Safari, tap", "Tap")}`,
  blocked: "Notifications are blocked for SBLift. Allow them in your device’s settings, then come back.",
  unsupported: "This browser can’t show notifications.",
};

/** Settings → App. Applies to this device only, right away. */
export function DeviceNotificationsSetting(props: Props) {
  const { state, error, pending, set } = usePush(props);
  const help = state ? HELP[state] : undefined;
  return (
    <section className="glass mt-4 rounded-[20px] px-4 py-2.5" aria-label="Phone notifications">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="push-device" className="text-fg">
          Notifications on this device
        </label>
        {help ? null : (
          <Switch.Root
            id="push-device"
            checked={state === "on"}
            disabled={pending || state === null}
            onCheckedChange={set}
            className="relative h-7 w-12 shrink-0 rounded-full bg-white/10 transition-colors data-[state=checked]:bg-accent-fill"
          >
            <Switch.Thumb className="block h-6 w-6 translate-x-0.5 rounded-full bg-fg transition-transform data-[state=checked]:translate-x-[22px] data-[state=checked]:bg-accent-ink" />
          </Switch.Root>
        )}
      </div>
      {help ? <p className="mt-1 pb-1 text-sm text-fg-2">{help}</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
    </section>
  );
}

const DISMISSED = "sblift:push-offer";

/** In the inbox and under the bell, until it's on or closed. */
export function DeviceNotificationsOffer(props: Props) {
  const { state, error, pending, set } = usePush(props);
  const [closed, setClosed] = useState(false);
  if (closed || (state !== "off" && state !== "install") || dismissed()) return null;
  return (
    <section aria-label="Phone notifications" className="glass mb-5 rounded-[var(--radius-panel)] p-4">
      <div className="flex items-start gap-3">
        <Bell size={22} strokeWidth={1.8} aria-hidden className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Get notified on this device</p>
          {state === "install" ? <p className="mt-1 text-sm text-fg-2">{INSTALL}</p> : null}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={() => {
            try {
              localStorage.setItem(DISMISSED, "1");
            } catch {}
            setClosed(true);
          }}
          className="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-fg-3"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      {state === "off" ? (
        <Button block size="sm" className="mt-3" disabled={pending} onClick={() => set(true)}>
          {pending ? "Turning on…" : "Turn on"}
        </Button>
      ) : null}
      {error ? <p role="alert" className="mt-2 text-sm text-danger">{error}</p> : null}
    </section>
  );
}
function dismissed() {
  try {
    return localStorage.getItem(DISMISSED) !== null;
  } catch {
    return false;
  }
}

/** Once per opening of the app. */
export function PushKeeper({ userId }: { userId: string }) {
  useEffect(() => void keepPush(userId).catch(() => {}), [userId]);
  return null;
}
