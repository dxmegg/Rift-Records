import { useEffect, useState, type FormEvent } from "react";
import {
  localGoalDay,
  PERSONAL_GOAL_LIMIT,
  PERSONAL_GOAL_TARGET_LIMIT,
  type PersonalGoal,
  type PersonalGoalInput,
  type PersonalGoalsState,
} from "../../shared/personal-goals";
import { QUEUE_SCOPE_NORMAL } from "../../shared/queues";
import { useChampionData, getChampionName } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { MODE_IDS, MODES } from "../lib/dataMode";
import { formatNumber } from "../lib/format";
import { ChampionCombobox } from "./ChampionCombobox";
import { DatePicker } from "./DatePicker";
import { FilterSelect } from "./MatchFilters";
import { scopeLabel } from "./QueueSelect";
import { INPUT_CLASS } from "./settings/parts";
import { Button } from "./ui/button";
import { Card, CardHeader, CardTitle } from "./ui/card";

const dateLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  });

export function PersonalGoals({ account, queue }: { account: string; queue?: number }) {
  const { data, error, refetch } = useScopedIpc(() => window.api.getPersonalGoals(), []);
  const champions = useChampionData();
  const [editing, setEditing] = useState<PersonalGoal | "new">();
  const [deleting, setDeleting] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const next = (data?.goals ?? []).reduce(
      (soonest, { endsAt }) => (endsAt > now ? Math.min(soonest, endsAt) : soonest),
      Infinity,
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(next - Date.now(), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [data, now]);

  async function update(id: string | undefined, input: PersonalGoalInput | null) {
    setSaving(true);
    setSaveError("");
    try {
      await window.api.updatePersonalGoal(id, input);
      setEditing(undefined);
      setDeleting(undefined);
      await refetch();
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message.replace(/^.*?Error: /, "")
          : "Could not update the goal.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="app-tile min-w-0 rounded-[var(--tile-radius)] p-[var(--tile-padding)]">
      <CardHeader className="mb-3 flex-wrap items-center gap-2 border-b border-line pb-2">
        <CardTitle className="text-title font-bold text-lol-text-bright">Personal goals</CardTitle>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={
            !data || !!error || saving || !!editing || data.goals.length >= PERSONAL_GOAL_LIMIT
          }
          onClick={() => {
            setSaveError("");
            setEditing("new");
            setDeleting(undefined);
          }}
        >
          Add goal
        </Button>
      </CardHeader>
      {error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status">Personal goals could not be loaded.</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p role="status" className="text-body text-lol-text">
          Loading goals…
        </p>
      ) : (
        <>
          {editing && (
            <GoalEditor
              key={editing === "new" ? "new" : editing.id}
              goal={editing === "new" ? undefined : editing}
              account={account}
              queue={queue}
              accounts={data.accounts}
              saving={saving}
              onCancel={() => {
                setEditing(undefined);
                setSaveError("");
              }}
              onSave={(goal) => void update(editing === "new" ? undefined : editing.id, goal)}
            />
          )}
          {saveError && (
            <p role="alert" className="my-2 text-body text-lol-loss-text">
              {saveError}
            </p>
          )}
          {data.goals.length >= PERSONAL_GOAL_LIMIT && (
            <p className="mb-2 text-caption text-lol-text">Remove a goal before adding another.</p>
          )}
          {!data.goals.length && !editing && (
            <p className="text-body text-lol-text">Set a target for games played or won.</p>
          )}
          {!!data.goals.length && (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.goals.map((goal) => {
                const { id, metric, target, progress, championId } = goal;
                const title = `${metric === "wins" ? "Win" : "Play"} ${formatNumber(target)} ${target === 1 ? "game" : "games"}`;
                const label =
                  goal.account === "all"
                    ? "All accounts"
                    : (data.accounts.find(({ puuid }) => puuid === goal.account)?.label ??
                      "Unavailable account");
                const closed = now >= goal.endsAt;
                return (
                  <li
                    key={id}
                    className="flex min-w-0 flex-col gap-1.5 rounded-tile border border-line p-3"
                  >
                    <h3 className="font-semibold text-lol-text-bright">{title}</h3>
                    <p className="break-words text-caption text-lol-text">
                      {label} · {goal.queue === null ? "All queues" : scopeLabel(goal.queue)}
                      {championId !== null && ` · ${getChampionName(champions, championId)}`}
                    </p>
                    <p className="text-caption text-lol-text">
                      {dateLabel(goal.startDay)} through {dateLabel(goal.lastDay)}
                    </p>
                    {progress === null ? (
                      <p className="text-body text-lol-text">Account unavailable</p>
                    ) : (
                      <>
                        <progress
                          aria-label={title}
                          className="w-full accent-lavender"
                          value={Math.min(progress, target)}
                          max={target}
                        />
                        <p className="text-body tabular-nums text-lol-text">
                          {formatNumber(progress)} / {formatNumber(target)}
                          {progress >= target && " · Achieved"}
                          {closed && " · Period closed"}
                        </p>
                      </>
                    )}
                    {progress === null && closed && (
                      <p className="text-caption text-lol-text">Period closed</p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center gap-2">
                      {deleting === id ? (
                        <>
                          <span className="text-caption text-lol-text">Remove this goal?</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => void update(id, null)}
                          >
                            Remove
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() => setDeleting(undefined)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            aria-label={`Edit goal: ${title}`}
                            onClick={() => {
                              setEditing(goal);
                              setDeleting(undefined);
                              setSaveError("");
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            aria-label={`Remove goal: ${title}`}
                            onClick={() => {
                              setDeleting(id);
                              setEditing(undefined);
                              setSaveError("");
                            }}
                          >
                            Remove
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

function GoalEditor({
  goal,
  account,
  queue,
  accounts,
  saving,
  onSave,
  onCancel,
}: {
  goal?: PersonalGoal;
  account: string;
  queue?: number;
  accounts: PersonalGoalsState["accounts"];
  saving: boolean;
  onSave: (goal: PersonalGoalInput) => void;
  onCancel: () => void;
}) {
  const [metric, setMetric] = useState(goal?.metric ?? "games");
  const [target, setTarget] = useState(String(goal?.target ?? 10));
  const [pickedAccount, setAccount] = useState(
    goal?.account ?? (accounts.some(({ puuid }) => puuid === account) ? account : "all"),
  );
  const [pickedQueue, setQueue] = useState(goal ? goal.queue : (queue ?? null));
  const [championId, setChampion] = useState(goal?.championId ?? null);
  const startDay = goal?.startDay ?? localGoalDay(new Date());
  const [lastDay, setLastDay] = useState(goal?.lastDay ?? startDay);
  const queueOptions = MODE_IDS.flatMap((id) => {
    const { queue, label } = MODES[id];
    return queue === undefined ? [] : [{ value: queue, label }];
  });
  queueOptions.push({ value: QUEUE_SCOPE_NORMAL, label: scopeLabel(QUEUE_SCOPE_NORMAL) });
  if (pickedQueue !== null && !queueOptions.some(({ value }) => value === pickedQueue)) {
    queueOptions.push({ value: pickedQueue, label: scopeLabel(pickedQueue) });
  }
  const accountAvailable =
    pickedAccount === "all" || accounts.some(({ puuid }) => puuid === pickedAccount);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({
      metric,
      target: Number(target),
      account: pickedAccount,
      queue: pickedQueue,
      championId,
      lastDay,
    });
  }
  return (
    <form className="mb-3 rounded-tile border border-line p-3" onSubmit={submit}>
      <fieldset disabled={saving} className="flex flex-wrap items-end gap-3">
        <legend className="mb-2 font-semibold text-lol-text-bright">
          {goal ? "Edit goal" : "New goal"}
        </legend>
        <div role="group" aria-label="Goal type">
          <FilterSelect
            title="Goal type"
            value={metric}
            onChange={(value) => setMetric(value ?? "games")}
            placeholder="Games played"
            options={[
              { value: "games", label: "Games played" },
              { value: "wins", label: "Games won" },
            ]}
          />
        </div>
        <label className="grid gap-1 text-caption text-lol-text">
          Target
          <input
            type="number"
            min={1}
            max={PERSONAL_GOAL_TARGET_LIMIT}
            required
            className={`${INPUT_CLASS} w-24`}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </label>
        <div role="group" aria-label="Goal mode">
          <FilterSelect
            title="Goal mode"
            value={pickedQueue ?? undefined}
            onChange={(value) => setQueue(value ?? null)}
            placeholder="All queues"
            options={queueOptions}
          />
        </div>
        <div role="group" aria-label="Goal account">
          <FilterSelect
            title="Goal account"
            value={accountAvailable && pickedAccount !== "all" ? pickedAccount : undefined}
            onChange={(value) => setAccount(value ?? "all")}
            placeholder={accountAvailable ? "All accounts" : "Choose another account"}
            options={[
              ...(!accountAvailable ? [{ value: "all", label: "All accounts" }] : []),
              ...accounts.map(({ puuid: value, label }) => ({ value, label })),
            ]}
          />
        </div>
        <ChampionCombobox
          value={championId}
          onChange={setChampion}
          placeholder="All champions"
          showControls
        />
        <div className="grid gap-1" role="group" aria-label="Last day included">
          <span className="text-caption text-lol-text">Last day included</span>
          <DatePicker value={lastDay} onChange={setLastDay} placeholder="Choose a day" />
        </div>
        <div className="flex gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={!lastDay || lastDay < startDay || !accountAvailable}
          >
            Save goal
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </fieldset>
      <p className="mt-2 text-caption text-lol-text">
        Starts {dateLabel(startDay)} at local midnight.
      </p>
      {lastDay && lastDay < startDay && (
        <p role="status" className="text-caption text-lol-loss-text">
          Choose a last day on or after the start day.
        </p>
      )}
    </form>
  );
}
