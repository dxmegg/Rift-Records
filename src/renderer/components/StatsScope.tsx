import { useEffect, useState } from "react";
import type { AccountListItem } from "../../shared/api";
import { getAccountsWithData } from "../hooks/useChampions";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { scopeLabel } from "./QueueSelect";

export function StatsScope({
  account,
  queue,
  period,
}: {
  account: string;
  queue?: number;
  period: string;
}) {
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  useEffect(() => {
    let active = true;
    getAccountsWithData().then(
      (saved) => {
        if (active) setAccounts(saved);
      },
      () => {
        if (active) setAccounts([]);
      },
    );
    return () => {
      active = false;
    };
  }, [account]);
  const selected = accounts.find((entry) => entry.puuid === account);
  const label =
    account === ALL_ACCOUNTS_SENTINEL || account === "all"
      ? "All accounts"
      : selected?.gameName
        ? [selected.gameName, selected.tagLine].filter(Boolean).join("#")
        : "Selected account";

  return (
    <p className="flex flex-wrap gap-x-3 text-sm text-lol-text">
      <span>{label}</span>
      <span>{queue == null ? "All queues" : scopeLabel(queue)}</span>
      <span>{period}</span>
    </p>
  );
}
