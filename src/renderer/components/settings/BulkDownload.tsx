import { useEffect, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { EmptyState } from "../EmptyState";
import { Checkbox } from "../ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Button } from "./parts";

type SavedAccount = Awaited<ReturnType<typeof window.api.getSavedSummoners>>[number];

function accountLabel(account: SavedAccount): string {
  return account.game_name ? `${account.game_name}#${account.tag_line ?? ""}` : account.puuid;
}

export function AccountPicker({
  disabled,
  onConfirm,
  label = "Accounts",
  confirmVerb = "Download",
}: {
  disabled: boolean;
  onConfirm: (puuids: string[]) => void;
  label?: string;
  confirmVerb?: string;
}) {
  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    void window.api
      .getSavedSummoners()
      .then((list) => setAccounts(list.filter((account) => account.games > 0)))
      .catch((err: unknown) => console.error("Failed to load saved accounts:", err));
  }, [open]);

  const toggle = (puuid: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(puuid);
      else next.delete(puuid);
      return next;
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="subtle" disabled={disabled} className="min-w-36">
          {label} <ChevronDownIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2">
        <div className="flex gap-2">
          <Button
            variant="subtle"
            className="h-7 flex-1"
            onClick={() => setPicked(new Set(accounts.map((account) => account.puuid)))}
          >
            Select all
          </Button>
          <Button variant="subtle" className="h-7 flex-1" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
        </div>
        <div className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
          {accounts.length === 0 && <EmptyState text="No accounts with games yet." />}
          {accounts.map((account) => (
            <label
              key={account.puuid}
              className="flex cursor-pointer items-center gap-2.5 rounded-tile px-2 py-1.5 text-body text-lol-text-bright hover:bg-white/[0.05]"
            >
              <Checkbox
                checked={picked.has(account.puuid)}
                onCheckedChange={(state) => toggle(account.puuid, state === true)}
              />
              <span className="min-w-0 flex-1 truncate">{accountLabel(account)}</span>
              <span className="shrink-0 font-mono tabular-nums text-lol-text">
                {account.games} {account.games === 1 ? "game" : "games"}
              </span>
            </label>
          ))}
        </div>
        <Button
          className="w-full"
          disabled={picked.size === 0}
          onClick={() => {
            setOpen(false);
            onConfirm([...picked]);
          }}
        >
          {confirmVerb} {picked.size} {picked.size === 1 ? "account" : "accounts"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
