import { Download, Globe, Sparkles } from "lucide-react";
import ChampionIcon from "./ChampionIcon";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { newlyEnded, type JobSnapshot } from "../../shared/jobs";
import { invalidateStaticCaches } from "../hooks/useChampions";
import { useUpdater } from "../hooks/useUpdater";
import { formatTimeAgo } from "../lib/format";
import {
  clearNotifications,
  hasNotification,
  markNotificationsRead,
  notify,
  onNotificationAdded,
  removeNotification,
  useNotifications,
} from "../lib/notifications";
import { BellIcon, XIcon } from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const JOBS_PATH = "/tools/jobs";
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
        // Here, not on the Static data page: the job may end after the user has left it
        if (job.kind === "static") invalidateStaticCaches();
        notify({
          icon: "transfer",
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
    const title = `Version ${info.latest} is available`;
    // Saved from an earlier start
    if (hasNotification(title)) return;
    notify({
      icon: "update",
      title,
      description: "Install it with the download button in the top bar.",
    });
  }, [info]);
}

// The bell in the top bar: what happened, newest first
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
        className={`titlebar-no-drag relative flex size-[33px] items-center justify-center rounded-item border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
          open
            ? "border-lol-crimson/60 bg-lol-crimson/20 text-lol-text-bright"
            : "border-lol-border/60 bg-lol-card/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
        }`}
      >
        <BellIcon className="h-[19px] w-[19px]" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-item bg-lol-crimson px-1 text-center text-caption font-bold leading-4 text-on-accent">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[386px] rounded-panel border-line bg-lol-card p-0 text-lol-text">
        <div className="flex items-center justify-between border-b border-lol-border/60 px-5 py-4">
          <span className="text-title font-semibold text-lol-text-bright">Notifications</span>
          {list.length > 0 && (
            <button
              type="button"
              onClick={clearNotifications}
              className="text-caption text-lavender hover:text-lol-text-bright"
            >
              Clear all
            </button>
          )}
        </div>
        {list.length === 0 ? (
          <p className="px-3 py-6 text-center text-body">Nothing yet.</p>
        ) : (
          <ul data-surface="operate" className="max-h-[min(430px,72vh)] overflow-y-auto">
            {list.map((item) => (
              <li
                key={item.id}
                className="group flex items-center gap-3 border-b border-lol-border/40 px-5 py-[11px] last:border-b-0 hover:bg-white/5"
              >
                {item.championId != null ? (
                  <ChampionIcon size={40} championId={item.championId} className="rounded-inner" />
                ) : item.icon === "transfer" ? (
                  <Globe className="size-10 shrink-0 rounded-inner bg-lavender/10 p-2.5 text-lavender" />
                ) : item.icon === "update" ? (
                  <Download className="size-10 shrink-0 rounded-inner bg-lavender/10 p-2.5 text-lavender" />
                ) : item.path === "/whats-new" || item.icon === "release" ? (
                  <Sparkles className="size-10 shrink-0 rounded-inner bg-lavender/10 p-2.5 text-lavender" />
                ) : (
                  <BellIcon className="size-10 shrink-0 rounded-inner bg-lavender/10 p-2.5 text-lavender" />
                )}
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
                  <p className="text-body font-semibold text-lol-text-bright">{item.title}</p>
                  {item.description && (
                    <p className="text-caption [overflow-wrap:anywhere]">{item.description}</p>
                  )}
                  <p className="mt-0.5 text-caption text-fg-subtle">
                    {Date.now() - item.at < 60_000 ? "Just now" : formatTimeAgo(item.at)}
                  </p>
                </button>
                <button
                  type="button"
                  title="Remove"
                  aria-label="Remove"
                  onClick={() => removeNotification(item.id)}
                  className="shrink-0 text-fg-subtle hover:text-lol-text-bright"
                >
                  <XIcon className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
