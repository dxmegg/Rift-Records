import { useEffect, useState } from "react";
import type { MatchListItem } from "../../../shared/api";
import { QUEUE_LABELS } from "../../../shared/queues";
import { formatNumber, formatTimeAgo, gameEndedAt } from "../../lib/format";
import { fmtClock, kdaRatio } from "../../lib/live";
import { PeakStats } from "./PeakStats";
import AugmentIcon from "../AugmentIcon";
import { parseAugmentIds } from "../AugmentGrid";
import ChampionIcon from "../ChampionIcon";
import ItemIcon from "../ItemIcon";
import { Panel } from "../Panel";
import { Title } from "./shared";

function Metric({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-card border border-lol-border/60 bg-black/25 px-3 py-2">
      <div className="font-display text-label font-bold uppercase tracking-widest text-lol-text">
        {label}
      </div>
      <div
        className={`font-display text-section font-bold tabular-nums ${tone || "text-lol-text-bright"}`}
      >
        {value}
      </div>
    </div>
  );
}

// The most recent stored game with everything the post-game screen gave us (damage, augments, items),
// plus how strong your champion got in it, as recorded while it was being played.
export function LiveLastGame() {
  // undefined while the first read is running, null when nothing is stored
  const [match, setMatch] = useState<MatchListItem | null>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      window.api
        .getHomeMatchList("all", undefined, 1)
        .then((p) => {
          if (cancelled) return;
          setMatch(p.matches[0] ?? null);
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    void load();
    const off = window.api.onGamesUpdated(() => void load());
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  if (!match)
    return (
      <Panel variant="tile">
        <p className="text-body text-lol-text" role="status">
          {failed
            ? "Could not load the last game."
            : match === null
              ? "No games stored yet."
              : "Loading…"}
        </p>
      </Panel>
    );
  const augments = parseAugmentIds(match.augment_ids);
  const items = [
    match.item0,
    match.item1,
    match.item2,
    match.item3,
    match.item4,
    match.item5,
    match.item6,
  ].filter((id): id is number => typeof id === "number" && id > 0);
  const win = match.win === 1;
  const minutes = Math.max(match.game_duration / 60, 1 / 60);

  return (
    <Panel variant="tile" accent={win ? "var(--color-lol-win)" : "var(--color-lol-loss)"}>
      <Title
        aside={<span className="text-body text-lol-text">{formatTimeAgo(gameEndedAt(match))}</span>}
      >
        {QUEUE_LABELS[match.queue_id] ?? `Queue ${match.queue_id}`}
      </Title>

      <div className="flex flex-wrap items-center gap-5">
        <ChampionIcon championId={match.champion_id} size={64} className="rounded-card" />
        <div>
          <div
            className={`font-display text-headline font-bold leading-tight ${match.is_remake ? "text-lol-text" : win ? "text-lol-win" : "text-lol-loss-text"}`}
          >
            {match.is_remake ? "Remake" : win ? "Victory" : "Defeat"} ·{" "}
            {fmtClock(match.game_duration)}
          </div>
          <div className="font-display text-section font-bold text-lol-text-bright">
            {match.kills} / <span className="text-lol-loss-text">{match.deaths}</span> /{" "}
            {match.assists}
            <span className="ml-3 text-body font-semibold text-lol-win">
              {kdaRatio(match.kills, match.deaths, match.assists).toFixed(2)} KDA
            </span>
          </div>
        </div>
        {augments.length > 0 && (
          <div className="flex gap-1.5">
            {augments.map((id) => (
              <AugmentIcon key={id} augmentId={id} size={36} />
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {items.map((id, i) => (
            <span
              key={`${id}-${i}`}
              className="inline-flex rounded-tile border border-lol-border/50 bg-black/30 p-px"
            >
              <ItemIcon itemId={id} size={30} />
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <Metric
          label="Damage dealt"
          value={formatNumber(match.total_damage_dealt)}
          tone="text-lol-crimson"
        />
        <Metric
          label="Damage taken"
          value={formatNumber(match.total_damage_taken)}
          tone="text-lol-assist"
        />
        <Metric
          label="Damage / min"
          value={formatNumber(Math.round(match.total_damage_dealt / minutes))}
          tone="text-lol-crimson"
        />
        <Metric label="Healed" value={formatNumber(match.total_heal)} tone="text-lol-win" />
        <Metric label="Gold earned" value={formatNumber(match.gold_earned)} />
        <Metric
          label="CS"
          value={`${match.cs ?? 0} · ${((match.cs ?? 0) / minutes).toFixed(1)}/min`}
        />
        <Metric label="Score" value={match.score != null ? match.score.toFixed(0) : "—"} />
      </div>

      <div className="mt-4">
        <div className="mb-2 font-display text-label font-bold uppercase tracking-widest text-lol-text">
          Your stats at the end of this game
        </div>
        <PeakStats gameId={match.game_id} championId={match.champion_id} />
      </div>
    </Panel>
  );
}
