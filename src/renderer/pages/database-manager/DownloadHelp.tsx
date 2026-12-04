import type { ReactNode } from "react";
import { CircleHelpIcon } from "lucide-react";
import {
  MAX_STEPS,
  MAX_TARGET_IDS,
  RIOT_SHARE,
  SOURCE_LABELS,
  riotGamesPerMinute,
  type DataSource,
} from "../../../shared/data-download";
import { RIOT_LIMITS, scaleLimits } from "../../../shared/rate-limit";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Button, formatDuration } from "../../components/settings/parts";
import { TIP_CLASS } from "../../components/TimeSeriesChart";

// Everything the Downloader page does not explain on itself, in one "How to use" popover

const SOURCE_HELP: Array<{ id: DataSource; text: string }> = [
  {
    id: "sgp-bulk",
    text: "Riot's match history service, 50 games per request, from the account's list of its last 1000 games. Brings challenges, pings, augments and the whole timeline with the skill order. Fills games already stored; it does not add new ones.",
  },
  {
    id: "sgp-single",
    text: "The same service and data, one game per request by its id. Slower, but also reaches stored games the list no longer shows, when the service still has them.",
  },
  {
    id: "lcu-details",
    text: "The League client: adds games of the account that are not stored yet (the ids come from the service's list, so the last 1000 games). Game details and augments; the other data comes with a later gap fill.",
  },
  {
    id: "lcu-timeline",
    text: "The League client: the timeline of stored games that have none. It has no skill order, so it is the last resort.",
  },
  {
    id: "match-v5",
    text: "Riot's public API through the app's proxy. Challenges, pings and, in Fill gaps, the timeline with the skill order. No Mayhem. Works without the client.",
  },
  {
    id: "match-v5-ids",
    text: "Riot's public API: walks the account's whole Match-V5 list (up to 10 000 ids, not only the last 1000) and stores the games missing here, without a timeline. No Mayhem.",
  },
];

// Measured on single runs (see the note under the table) or worked out from the limits
const LOCAL_TIMES: Array<{ label: string; perGameS: number; note: string }> = [
  {
    label: "SGP bulk",
    perGameS: 0.25,
    note: "18 games in 3 s; mostly the download, ~1.1 MB a game",
  },
  { label: "SGP single", perGameS: 1.4, note: "3 games in 4.3 s" },
  { label: "LCU timeline", perGameS: 1, note: "2 games in 2 s" },
  { label: "LCU game details", perGameS: 1, note: "not measured, about like LCU timeline" },
];

const COUNTS = [100, 500, 1000];

const RIOT_PACE = scaleLimits(RIOT_LIMITS, RIOT_SHARE);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[12px] font-bold uppercase tracking-wider text-lol-gold">{title}</h3>
      <div className="space-y-1.5 text-[12.5px] leading-relaxed text-lol-text-bright">
        {children}
      </div>
    </section>
  );
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return (
    <p>
      <span className="font-semibold text-lol-text-bright">{name}:</span>{" "}
      <span className="text-lol-text">{children}</span>
    </p>
  );
}

function TimeTable() {
  const rows = [
    ...LOCAL_TIMES.map(({ label, perGameS, note }) => ({
      label,
      perMinute: 60 / perGameS,
      note,
    })),
    {
      label: "Match-V5 · Fill gaps",
      perMinute: riotGamesPerMinute(RIOT_PACE, "missing"),
      note: "from the limits: 2 requests a game",
    },
    {
      label: "Match-V5 · other modes",
      perMinute: riotGamesPerMinute(RIOT_PACE, "refresh"),
      note: "from the limits: 1 request a game",
    },
  ];
  return (
    <table className="w-full text-left text-[12px]">
      <thead className="text-[10.5px] uppercase tracking-wider text-lol-text">
        <tr>
          <th className="py-1 pr-2 font-semibold">Source</th>
          {COUNTS.map((count) => (
            <th key={count} className="py-1 pr-2 font-semibold">
              {count} games
            </th>
          ))}
          <th className="py-1 font-semibold">Based on</th>
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {rows.map((row) => (
          <tr key={row.label} className="border-t border-white/[0.05]">
            <td className="whitespace-nowrap py-1 pr-2">{row.label}</td>
            {COUNTS.map((count) => (
              <td key={count} className="whitespace-nowrap py-1 pr-2">
                ~{formatDuration((count / row.perMinute) * 60_000)}
              </td>
            ))}
            <td className="py-1 text-lol-text">{row.note}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function DownloadHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="subtle">
          <CircleHelpIcon className="size-3.5" /> How to use
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={`${TIP_CLASS} max-h-[75vh] w-[min(720px,calc(100vw-2rem))] space-y-4 overflow-y-auto p-4 text-left`}
      >
        <Section title="In short">
          <p>
            Pick a source (or Smart fill), a mode and the accounts, optionally narrow the games with
            Targets, then press <b>Check and plan</b> to see what would happen. <b>Start</b> checks
            the client and the sources again and offers a backup before anything is written.
          </p>
        </Section>

        <Section title="Sources">
          <Term name="Smart fill">
            Fills gaps with the best source for each game, as steps: SGP bulk for games on the
            service's list, SGP single for the rest, Match-V5 when the service fails, then the
            client's timeline. Each step only asks for what the steps before it did not get. Check
            and plan shows how the games split between the sources first; it lists each account's
            games on the service, so it needs the client and takes a few seconds per account with
            gaps.
          </Term>
          {SOURCE_HELP.map(({ id, text }) => (
            <Term key={id} name={SOURCE_LABELS[id]}>
              {text}
            </Term>
          ))}
          <p className="text-lol-text">
            The panel "What each source can do" below the buttons sums this up in a table.
          </p>
        </Section>

        <Section title="Modes">
          <Term name="Fill gaps">
            Stored games still missing data (challenges, timeline or skill order). Games a source
            already answered it does not have are left out.
          </Term>
          <Term name="Refresh stored">
            Every stored game in the targets again, also complete ones and those set aside.
          </Term>
          <Term name="New games">
            Games the source lists that are not stored yet. Targets can only pick game ids here.
          </Term>
          <p className="text-lol-text">A source only offers the modes it can do.</p>
        </Section>

        <Section title="Accounts, targets and steps">
          <Term name="This account">The account signed in to the League client now.</Term>
          <Term name="Picked accounts">
            Choose with "Pick accounts…" first; Check and plan and Start use them.
          </Term>
          <Term name="All saved accounts">
            Every account signed in to this app that has games. Never other players.
          </Term>
          <Term name="Targets">
            Narrow the games: pasted game ids (up to {MAX_TARGET_IDS}, with or without the server
            prefix), a date range, a patch like 16.23 or one queue. Empty means all.
          </Term>
          <Term name="Sent from another page">
            The Scanner's findings, a repair plan and the Game Inspector's Download again open this
            page with SGP single, Refresh stored and the games' ids filled in. Check missing games
            in Accounts opens it with that account picked and LCU game details, New games. A note
            above the targets says where the games came from; nothing starts on its own.
          </Term>
          <Term name="Steps">
            "Add step" puts the source and mode above on a list; Start then runs the list one step
            after another over the same accounts (at most {MAX_STEPS}). New games can only be the
            first step. With an empty list Start runs the source and mode above. A step that fails
            hands over to the next one; the log says why it stopped.
          </Term>
        </Section>

        <Section title="During and after a run">
          <Term name="Pause and Stop">
            In the job panel. Pause holds the run before the next game or batch.
          </Term>
          <Term name="Continue">
            After Stop: goes on from the step and account the run stood at. Kept only while the app
            runs.
          </Term>
          <Term name="Retry failed">Runs the games that failed once more.</Term>
          <Term name="Verify">
            At the end the run's games are checked again as the Scanner counts gaps: before → after.
          </Term>
          <Term name="Copy report">
            A text summary to paste anywhere: steps, counts, reasons, failed game ids. Account names
            become "Account 1, 2…", player ids are cut out.
          </Term>
          <p className="text-lol-text">
            The run works in the background: you can open other pages or reload the window and come
            back. Closing the app stops it. Only one thing writes to the database at a time. The log
            is also saved to downloads.log.
          </p>
        </Section>

        <Section title="How many games can it find?">
          <p>
            <b>The match history service lists the last 1000 games of an account</b> (checked: the
            page after 1000 is empty). SGP bulk, LCU game details and Smart fill's listing stop
            there. SGP single reaches older games, but only ones already stored here, by id.
          </p>
          <p>
            Match-V5 old IDs walks up to 10 000 ids per account; how far back Riot keeps them has
            not been measured. Fill gaps and Refresh stored never find new games: they work on games
            already stored.
          </p>
        </Section>

        <Section title="How long does it take?">
          <TimeTable />
          <p className="text-lol-text">
            Rough numbers from single short runs; SGP bulk depends mostly on your connection (100
            games are about 107 MB). Listing an account's games adds a few seconds per account.
          </p>
        </Section>

        <Section title="What cannot be downloaded">
          <ul className="list-disc space-y-1 pl-5">
            <li>Mayhem games from Match-V5: Riot's API does not serve them (answers 403).</li>
            <li>
              Custom Mayhem games from the match history service: it does not keep them. Whether the
              client still has their timeline is not known; Smart fill tries.
            </li>
            <li>
              New games older than the last 1000 on the service, unless Match-V5 has them (not
              Mayhem).
            </li>
            <li>
              Games a source answered it does not have (404): they are set aside and Fill gaps skips
              them; Refresh stored still tries.
            </li>
            <li>The skill order from the client's timeline.</li>
            <li>Games of accounts never signed in to this app.</li>
            <li>
              Games deleted in the Game Inspector: downloads and syncs skip them, so they do not
              come back.
            </li>
          </ul>
        </Section>

        <Section title="Download rate">
          <p>
            <b>Match history service and League client:</b> no published limits, so one request at a
            time, half a second apart. A 429 (too many requests) waits and asks again.
          </p>
          <p>
            <b>Riot API (Match-V5):</b> the app's key allows 20 requests per second and 100 per 2
            minutes; the downloader uses {Math.round(RIOT_SHARE * 100)}% ({RIOT_PACE[0].max} per
            second, {RIOT_PACE[1].max} per 2 minutes) to leave room for the rest of the app. Fill
            gaps takes 2 requests a game, so about{" "}
            {Math.round(riotGamesPerMinute(RIOT_PACE, "missing"))} games a minute; the other modes
            about {Math.round(riotGamesPerMinute(RIOT_PACE, "refresh"))}. A 429 pauses the run until
            Riot allows it again.
          </p>
          <p className="text-lol-text">
            Ten failures in a row stop the run: then the source is down, not the games.
          </p>
        </Section>
      </PopoverContent>
    </Popover>
  );
}
