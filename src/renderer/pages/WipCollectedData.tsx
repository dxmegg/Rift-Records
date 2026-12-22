import { BackLink } from "../components/BackLink";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";

// [data, source, collecting code (under src/main), stored in]
type Row = [string, string, string, string];

// Kept by hand: add a line here when the app starts collecting something new
const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "Match",
    rows: [
      [
        "Match as first received (all 10 players, teams, bans)",
        "League client, match history service or Riot Match-V5",
        "lcu/capture.ts, lcu/backfill.ts, data-download.ts → db/ingest.ts",
        "games.raw_gz, match_participants, match_teams, match_bans",
      ],
      [
        "Whole match summary, with every mission and non-numeric challenge",
        "Match history service (SGP)",
        "lcu/historyService.ts, lcu/bulkDownload.ts",
        "post_game_data: sgp_summary",
      ],
      [
        "Public API match (bounty level, bait pings, champion skin); not Mayhem",
        "Riot Match-V5, for games already stored",
        "data-download.ts",
        "post_game_data: match_v5 (new games: games.raw_gz)",
      ],
      [
        "Numeric challenges and general mission counters",
        "SGP or Riot Match-V5",
        "db/payload-parse.ts",
        "match_participant_challenges",
      ],
      [
        "Timeline: per-minute frames and events",
        "SGP, League client or Riot Match-V5",
        "lcu/historyService.ts, db/timeline.ts",
        "match_timeline_frames, match_timeline_events, match_timeline_status.raw_gz",
      ],
    ],
  },
  {
    title: "During and around a game",
    rows: [
      [
        "Live game: items, skills, spells, your stats over time, last champion select",
        "Live Client Data API, League client",
        "lcu/live.ts",
        "live_game_data, live_stat_peaks",
      ],
      [
        "Champion and pick order swap offers",
        "League client champion select events",
        "lcu/capture.ts → post-game.ts",
        "post_game_data: champ_select",
      ],
      [
        "LP and rank change (ranked games)",
        "League client ranked stats, before and after",
        "post-game.ts",
        "post_game_data: lp_change",
      ],
      [
        "End-of-game screen, mastery, honor, statstones, challenge changes, Mayhem counters",
        "League client after the game",
        "post-game.ts",
        "post_game_data: eog, mastery_updates, mastery_changes, honor, honor_profile, statstones, challenge_changes, counters",
      ],
    ],
  },
  {
    title: "Local files",
    rows: [
      [
        "Replay statistics (disconnects, mutes, AFK and more)",
        ".rofl files in the Replays folder",
        "lcu/local-files.ts, game-files.ts",
        "post_game_data: rofl",
      ],
      [
        "Highlight clips of a game (file names, not the video)",
        "Highlights folder",
        "lcu/local-files.ts",
        "post_game_data: highlights",
      ],
    ],
  },
  {
    title: "Account",
    rows: [
      [
        "Rank, mastery, challenges and honor of your accounts",
        "League client or Riot API",
        "lcu/profile.ts, account-data-job.ts",
        "summoner",
      ],
    ],
  },
];

const HEADINGS = ["Data", "Source", "Code (src/main)", "Stored in"];

export default function WipCollectedData() {
  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <BackLink to="/wip" label="Dev tab" />
      <PageHeader titleStyle="utility" artKey="Ekko" title="Collected data" />
      {GROUPS.map((group) => (
        <Panel key={group.title}>
          <h2 className="mb-3 font-display text-title font-semibold text-lol-text-bright">
            {group.title}
          </h2>
          <table className="w-full table-fixed text-left text-body">
            <thead className="text-fg-subtle">
              <tr>
                {HEADINGS.map((heading) => (
                  <th key={heading} className="pb-2 pr-4 font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {group.rows.map((row) => (
                <tr key={row[0]} className="border-t border-line align-top">
                  {row.map((cell, i) => (
                    <td
                      key={i}
                      className={`break-words py-2 pr-4 ${i === 0 ? "text-lol-text-bright" : "text-lol-text"}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ))}
    </div>
  );
}
