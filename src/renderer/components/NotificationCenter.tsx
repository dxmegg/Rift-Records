import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { newlyEnded, type JobSnapshot } from "../../shared/jobs";
import { useUpdater } from "../hooks/useUpdater";
import { formatTimeAgo } from "../lib/format";
import {
  clearNotifications,
  markNotificationsRead,
  notify,
  onNotificationAdded,
  removeNotification,
  useNotifications,
} from "../lib/notifications";
import { BellIcon, XIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const JOBS_PATH = "/wip/database-manager/jobs";
const ENDED: Partial<Record<JobSnapshot["state"], string>> = {
  done: "Finished",
  failed: "Failed",
  cancelled: "Stopped",
};

// Notes about jobs that end while the program is open: the ones already over at start are old news
function useJobNotifications() {
  useEffect(() => {
    let known: Map<string, JobSnapshot["state"]> | null = null;
    const seen = (jobs: JobSnapshot[]) => {
      const ended = newlyEnded(known, jobs);
      known = new Map(jobs.map((job) => [job.id, job.state]));
      for (const job of ended) {
        notify({
          title: `${ENDED[job.state]}: ${job.title}`,
          description: job.error ?? undefined,
          path: JOBS_PATH,
        });
      }
    };
    const off = window.api.onJobsUpdate((update) => seen(update.jobs));
    // Also points the main process's job updates at this window
    void window.api.getJobsState().then((state) => known ?? seen(state.jobs));
    return off;
  }, []);
}

function useUpdateNotification() {
  const { info } = useUpdater();
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!info?.hasUpdate || !info.latest || told.current === info.latest) return;
    told.current = info.latest;
    notify({
      title: `Version ${info.latest} is available`,
      description: "Install it with the download button in the top bar.",
    });
  }, [info]);
}

// The bell in the top bar: what happened while the program was open, newest first
export function NotificationCenter() {
  const navigate = useNavigate();
  const { list, unread } = useNotifications();
  const [open, setOpen] = useState(false);
  useJobNotifications();
  useUpdateNotification();

  useEffect(
    () =>
      onNotificationAdded((item) => {
        const path = item.path;
        toast(item.title, {
          description: item.description,
          action: path ? { label: "Open", onClick: () => navigate(path) } : undefined,
        });
      }),
    [navigate],
  );

  const label = unread > 0 ? `Notifications, ${unread} new` : "Notifications";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Also on close: what came in while the list was open has been seen
        markNotificationsRead();
      }}
    >
      <PopoverTrigger
        title={label}
        aria-label={label}
        className={`titlebar-no-drag relative flex h-8 w-8 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson/60 ${
          open
            ? "border-lol-crimson/60 bg-lol-crimson/20 text-lol-text-bright"
            : "border-lol-border/60 bg-lol-card/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
        }`}
      >
        <BellIcon className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-lol-crimson px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-80 border-lol-border bg-lol-card p-0 text-lol-text">
        <div className="flex items-center justify-between border-b border-lol-border/60 px-3 py-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-lol-gold">
            Notifications
          </span>
          {list.length > 0 && (
            <button
              type="button"
              onClick={clearNotifications}
              className="text-[11.5px] text-lol-text hover:text-lol-text-bright"
            >
              Clear all
            </button>
          )}
        </div>
        {list.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12.5px]">Nothing yet.</p>
        ) : (
          <ul className="max-h-96 overflow-y-auto">
            {list.map((item) => (
              <li
                key={item.id}
                className="group flex items-start gap-2 border-b border-lol-border/40 px-3 py-2 last:border-b-0 hover:bg-white/5"
              >
                <button
                  type="button"
                  disabled={!item.path}
                  onClick={() => {
                    if (!item.path) return;
                    setOpen(false);
                    navigate(item.path);
                  }}
                  className="min-w-0 flex-1 text-left disabled:cursor-default"
                >
                  <p className="text-[13px] text-lol-text-bright">{item.title}</p>
                  {item.description && (
                    <p className="text-[12px] [overflow-wrap:anywhere]">{item.description}</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-lol-text/70">
                    {Date.now() - item.at < 60_000 ? "Just now" : formatTimeAgo(item.at)}
                  </p>
                </button>
                <button
                  type="button"
                  title="Remove"
                  aria-label="Remove"
                  onClick={() => removeNotification(item.id)}
                  className="mt-0.5 shrink-0 text-lol-text/70 hover:text-lol-text-bright"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
