import type { ReactNode } from "react";
import { isAugmentQueue } from "../../../shared/queues";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useScopedIpc } from "../../hooks/useIpc";
import { modeScope, skillPriority } from "../../lib/live";
import AugmentIcon from "../AugmentIcon";
import { EmptyState } from "../EmptyState";
import ItemIcon from "../ItemIcon";
import { Panel } from "../Panel";
import { Button } from "../ui/button";
import { PANEL_HEADING } from "./shared";

const SHOWN = 6;
const games = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;

// Loading, error and empty states shared by the three blocks
function Block<T>({
  title,
  query,
  empty,
  children,
}: {
  title: string;
  query: { data: T[] | null; error: string | null; refetch: () => void };
  empty: string;
  children: (rows: T[]) => ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="font-display text-title font-semibold text-lol-text-bright">{title}</h3>
      {query.error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <EmptyState text="Could not read your saved games." />
          <Button size="sm" variant="outline" onClick={query.refetch}>
            Retry
          </Button>
        </div>
      ) : !query.data ? (
        <EmptyState text="Reading your saved games…" />
      ) : query.data.length ? (
        children(query.data)
      ) : (
        <EmptyState text={empty} />
      )}
    </section>
  );
}

function Picks({ rows }: { rows: Array<{ id: number; picks: number; icon: ReactNode }> }) {
  return (
    <ul className="flex flex-wrap gap-4">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-col items-center gap-1 text-caption text-lol-text">
          {row.icon}
          {games(row.picks)}
        </li>
      ))}
    </ul>
  );
}

// What you usually did on this champion in this mode. Several options with game counts, never one
// "right" build, and no win rates (Riot forbids them for augments).
export function LiveUsual({
  championId,
  name,
  queueId,
}: {
  championId: number;
  name: string;
  queueId: number;
}) {
  const [account] = useActiveAccount();
  const scope = account || "all";
  const queue = modeScope(queueId);
  const filters = [championId, queue, scope];
  const items = useScopedIpc(
    async () =>
      (await window.api.getChampionItemStats(championId, undefined, queue, scope))
        .filter((row) => !row.isTrinket)
        .slice(0, SHOWN),
    filters,
  );
  const skills = useScopedIpc(
    async () =>
      skillPriority(
        (await window.api.getChampionSkillOrders(championId, undefined, queue, scope)).topOrders,
      ).slice(0, 2),
    filters,
  );
  const augments = useScopedIpc(
    async () =>
      isAugmentQueue(queueId)
        ? (await window.api.getAugmentStats(championId, undefined, queue, scope)).slice(0, SHOWN)
        : [],
    filters,
  );

  return (
    <Panel variant="tile" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className={PANEL_HEADING}>Your usual on {name}</h2>
        <p className="text-body text-lol-text">From your saved games in this mode</p>
      </div>
      <Block title="Items" query={items} empty="No saved games with items.">
        {(rows) => (
          <Picks
            rows={rows.map((row) => ({
              id: row.item_id,
              picks: row.picks,
              icon: <ItemIcon itemId={row.item_id} size={44} />,
            }))}
          />
        )}
      </Block>
      <Block
        title="Skill max order"
        query={skills}
        empty="No saved games with a timeline that reached 15 skill points."
      >
        {(rows) => (
          <ul className="flex flex-col gap-1">
            {rows.map((row) => (
              <li key={row.order} className="flex items-baseline gap-3 text-body text-lol-text">
                <b className="font-mono text-title text-lol-text-bright">{row.order}</b>
                {games(row.picks)}
              </li>
            ))}
          </ul>
        )}
      </Block>
      {isAugmentQueue(queueId) && (
        <Block title="Augments you picked most" query={augments} empty="No saved augment picks.">
          {(rows) => (
            <Picks
              rows={rows.map((row) => ({
                id: row.augment_id,
                picks: row.picks,
                icon: <AugmentIcon augmentId={row.augment_id} size={44} />,
              }))}
            />
          )}
        </Block>
      )}
    </Panel>
  );
}
