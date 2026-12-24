/// <reference types="vite/client" />
import { useState } from "react";
import changelog from "../../../CHANGELOG.md?raw";
import earlyChangelog from "../../../CHANGELOG-EARLY.md?raw";
import { parseChangelog } from "../../shared/changelog";
import { useIpc } from "../hooks/useIpc";
import { PageHeader } from "./SplashHero";

type Kind = "new" | "fixed" | "improved";

const KINDS: Record<Kind, { label: string; className: string }> = {
  new: {
    label: "New",
    className: "border-lol-crimson/50 bg-lol-crimson/15 text-lol-crimson-bright",
  },
  fixed: { label: "Fixed", className: "border-lol-win/40 bg-lol-win/10 text-lol-win" },
  improved: {
    label: "Improved",
    className: "border-lol-border bg-white/[0.04] text-lol-text-bright",
  },
};

// The kind is read from the wording, so CHANGELOG.md stays plain "- " bullets
function kindOf(change: string): Kind {
  if (/^(new|added?|first)\b/i.test(change)) return "new";
  if (/\bfix(es|ed)?\b/i.test(change)) return "fixed";
  if (
    /^(bigger|faster|smaller|better|moved?|unified|the)\b|\b(re[a-z]+ed|rewritten|refactor|rebuilt|applied)\b/i.test(
      change,
    )
  )
    return "improved";
  // Most remaining bullets name a feature, e.g. "Live Game tab: ..."
  return "new";
}

// shortcut: self-check runs on import in dev only; move to a test file if the rules grow
if (import.meta.env.DEV) {
  console.assert(kindOf("Fixed two-part tags") === "fixed", "changelog kind: fixed");
  console.assert(kindOf("Rebuilt Settings") === "improved", "changelog kind: improved");
  console.assert(kindOf("Live Game tab: scoreboard") === "new", "changelog kind: new");
}

// Bundled with the build, so it matches the running version and works offline
const read = (text: string) =>
  parseChangelog(text).map((release) => ({
    ...release,
    changes: release.changes.map((change) => ({ text: change, kind: kindOf(change) })),
  }));

const RELEASES = read(changelog);
// From before the numbering started again: the same version numbers occur in both files
const EARLY = read(earlyChangelog);

const SHOWN_AT_FIRST = 3;
const TOTAL_CHANGES = [...RELEASES, ...EARLY].reduce((sum, r) => sum + r.changes.length, 0);

function formatDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function Release({
  release,
  latest,
  installed,
}: {
  release: ReturnType<typeof read>[number];
  latest: boolean;
  installed: boolean;
}) {
  const counts = (Object.keys(KINDS) as Kind[])
    .map((kind) => ({ kind, n: release.changes.filter((c) => c.kind === kind).length }))
    .filter(({ n }) => n > 0);

  return (
    <li className="relative pb-5 pl-8 last:pb-0">
      {/* Timeline dot; the line itself is the list's left border */}
      <span
        aria-hidden="true"
        className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 ${
          latest ? "border-lol-crimson bg-lol-crimson" : "border-lol-border bg-[var(--theme-card)]"
        }`}
      />
      <div className="grid gap-5 rounded-panel bg-lol-card/95 p-6 backdrop-blur-[22px] lg:grid-cols-[minmax(160px,17%)_1fr]">
        <div className="flex flex-col items-start gap-2">
          <h3 className="w-full text-[32px] font-semibold tracking-tight text-lol-text-bright">
            v{release.version}
          </h3>
          <span className="text-caption text-lol-text">{formatDate(release.date)}</span>
          {latest && (
            <span className="rounded-item bg-lol-crimson px-2 py-0.5 text-label font-bold  text-on-accent">
              Latest
            </span>
          )}
          {installed && (
            <span className="rounded-item border border-lol-border px-2 py-0.5 text-label font-bold  text-fg-subtle">
              Installed
            </span>
          )}
          <span className="flex w-full flex-wrap gap-1.5">
            {counts.map(({ kind, n }) => (
              <span
                key={kind}
                className={`rounded-tile border px-1.5 py-0.5 text-caption font-semibold font-mono tabular-nums ${KINDS[kind].className}`}
              >
                {n} {KINDS[kind].label.toLowerCase()}
              </span>
            ))}
          </span>
        </div>
        <ul className="divide-y divide-line">
          {release.changes.map(({ text, kind }) => (
            <li key={text} className="flex items-start gap-4 py-[18px]">
              <span
                className={`mt-px w-[84px] shrink-0 rounded-item border py-0.5 text-center text-label font-bold  ${KINDS[kind].className}`}
              >
                {KINDS[kind].label}
              </span>
              <span
                className={`text-[17px] leading-relaxed ${latest ? "text-lol-text-bright" : "text-lol-text"}`}
              >
                {text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

export function ChangelogSection() {
  const { data: version } = useIpc(() => window.api.getVersion(), []);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? RELEASES : RELEASES.slice(0, SHOWN_AT_FIRST);

  return (
    <section className="min-w-0">
      <PageHeader
        titleStyle="utility"
        artKey="Zoe"
        title="What’s new"
        subtitle={`${RELEASES.length + EARLY.length} releases · ${TOTAL_CHANGES} changes`}
      />
      <ol className="-mt-6 ml-1.5 border-l-2 border-lol-border/40">
        {shown.map((release) => (
          <Release
            key={release.version}
            release={release}
            latest={release === RELEASES[0]}
            installed={!!version && release.version === version}
          />
        ))}
      </ol>
      {RELEASES.length > SHOWN_AT_FIRST && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mt-4 h-9 w-full rounded-tile border border-lol-border/60 text-caption font-bold  text-lol-text transition-colors hover:border-lol-crimson/50 hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
        >
          {showAll
            ? "Show fewer releases"
            : `Show ${RELEASES.length - SHOWN_AT_FIRST} older releases`}
        </button>
      )}
      <details className="mt-4">
        <summary className="cursor-pointer rounded-tile border border-lol-border/60 px-4 py-2.5 text-caption font-bold  text-lol-text transition-colors hover:border-lol-crimson/50 hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson">
          Early builds ({EARLY.length} releases)
        </summary>
        <ol className="ml-1.5 mt-4 border-l-2 border-lol-border/40">
          {EARLY.map((release) => (
            <Release key={release.version} release={release} latest={false} installed={false} />
          ))}
        </ol>
      </details>
    </section>
  );
}
