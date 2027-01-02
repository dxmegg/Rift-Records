import { Link } from "react-router-dom";
import { Check, ChevronDown, Users, Settings, ArrowUpRight } from "lucide-react";
import { shortRegion } from "../../shared/regions";
import { formatNumber } from "../lib/format";
import { useEffect, useRef, useState } from "react";
import type { AccountListItem } from "../../shared/api";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getAccountsWithData } from "../hooks/useChampions";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";

const ICON_URL = (id: number) =>
  `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${id}.jpg`;

const accountName = (a: AccountListItem) =>
  a.gameName ? `${a.gameName}${a.tagLine ? `#${a.tagLine}` : ""}` : "Unknown";

function Avatar({ label, iconId, all }: { label: string; iconId?: number | null; all?: boolean }) {
  return (
    <span
      className={`flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-tile text-caption font-bold ${
        all ? "text-lavender" : "bg-black/40 text-lol-text-bright"
      }`}
    >
      {all ? (
        <Users className="size-4" />
      ) : iconId != null ? (
        <img src={ICON_URL(iconId)} alt="" className="h-full w-full object-cover" />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

// Active-account picker for the top bar.
export function AccountMenu() {
  const [activeAccount, setActiveAccount] = useActiveAccount();
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let requestId = 0;
    const refresh = () => {
      const id = ++requestId;
      const apply = (next: AccountListItem[]) => {
        if (id === requestId) setAccounts(next);
      };
      void getAccountsWithData()
        .then(apply)
        .catch(() => apply([]));
    };
    refresh();
    const unsubscribe = window.api.onGamesUpdated(refresh);
    return () => {
      requestId++;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (wrapRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const isAll = activeAccount === ALL_ACCOUNTS_SENTINEL;
  const current = accounts.find((a) => a.puuid === activeAccount);
  const label = isAll ? "All accounts" : current ? accountName(current) : "Unknown";

  const pick = (puuid: string) => {
    setActiveAccount(puuid);
    triggerRef.current?.focus();
    setOpen(false);
  };

  const rowClass = (active: boolean) =>
    `relative flex w-full items-center gap-3 rounded-inner px-3 py-3.5 [&>span:first-child]:size-10 text-left transition-colors ${
      active
        ? "bg-card-active text-lol-text-bright"
        : "text-lol-text hover:bg-white/[0.07] hover:text-lol-text-bright"
    }`;

  return (
    <div
      ref={wrapRef}
      className={`relative ${isAll ? "shrink-0" : "min-w-[72px] max-[1200px]:max-w-[240px] max-[1200px]:flex-auto max-[1200px]:[contain:inline-size]"}`}
    >
      <button
        ref={triggerRef}
        type="button"
        title={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-[33px] items-center gap-2 rounded-item border pl-1 pr-2.5 text-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
          isAll ? "whitespace-nowrap" : "w-full max-w-[240px]"
        } ${
          open
            ? "border-line-hover bg-card-active text-lol-text-bright"
            : "border-lol-border/60 bg-lol-card/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
        }`}
      >
        <Avatar label={label} iconId={current?.profileIconId} all={isAll} />
        <span className="truncate font-semibold">{label}</span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="rr-menu rr-menu-in absolute right-0 top-full z-50 mt-2 w-[356px] origin-top-right p-2.5">
          <h2 className="px-3 py-2.5 text-title font-semibold text-lol-text-bright">
            Saved accounts
          </h2>
          <div
            role="listbox"
            aria-label="Saved accounts"
            className="max-h-[min(60vh,480px)] overflow-y-auto"
          >
            <button
              type="button"
              role="option"
              aria-selected={isAll}
              onClick={() => pick(ALL_ACCOUNTS_SENTINEL)}
              className={rowClass(isAll)}
            >
              <Avatar label="All" all />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold leading-tight">All accounts</span>
                <span className="mt-1 block text-caption leading-tight text-lol-text">
                  {accounts.length} accounts
                  {accounts[0]?.uniqueGameCount != null &&
                    ` · ${formatNumber(accounts[0].uniqueGameCount)} games`}
                </span>
              </span>
              <Selection active={isAll} />
            </button>
            {accounts.map((account) => {
              const active = account.puuid === activeAccount;
              return (
                <button
                  key={account.puuid}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => pick(account.puuid)}
                  className={rowClass(active)}
                >
                  <Avatar label={accountName(account)} iconId={account.profileIconId} />
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate text-body font-semibold text-lol-text-bright"
                      title={accountName(account)}
                    >
                      {accountName(account)}
                    </span>
                    <span className="block text-caption text-lol-text">
                      {account.platform && shortRegion(account.platform) + " · "}
                      {formatNumber(account.gameCount)} games
                      {account.decidedGames > 0 &&
                        ` · ${((account.wins / account.decidedGames) * 100).toFixed(1)}% WR`}
                    </span>
                  </span>
                  <Selection active={active} />
                </button>
              );
            })}
          </div>
          <Link
            to="/settings"
            state={{ tab: "accounts" }}
            onClick={() => setOpen(false)}
            className="mt-1 flex items-center gap-3 border-t border-line px-3 py-3 text-body font-semibold text-lol-text hover:text-lol-text-bright"
          >
            <Settings className="size-4" />
            Manage accounts
            <ArrowUpRight className="ml-auto size-4" />
          </Link>
        </div>
      )}
    </div>
  );
}

function Selection({ active }: { active: boolean }) {
  return active ? (
    <Check aria-hidden className="size-5 rounded-full bg-lavender p-0.5 text-on-button" />
  ) : (
    <span aria-hidden className="size-5 rounded-full border border-line-hover" />
  );
}
