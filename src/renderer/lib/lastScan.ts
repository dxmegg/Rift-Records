import type { MissingDataScan } from "../../shared/api";

// The last scan of this session, with what it was run on, so the scanner and the Database Manager
// page show it again, say what it was for, and recheck one check on the same choice
// The account choice on the page: the account in the top bar, every shown account, picked ones,
// or every stored game
export type ScanAccounts = "account" | "all" | "picked" | "everything";

export type LastScan = {
  scan: MissingDataScan;
  accounts: ScanAccounts;
  picked: string[] | null;
  // The queue picked on the page, before the top bar's mode applies
  queue: number | undefined;
  scope: string;
  request: {
    puuid: string | null;
    puuids?: string[];
    everything?: boolean;
    queue: number | undefined;
  };
};

let last: LastScan | null = null;

export const getLastScan = () => last;

export function setLastScan(next: LastScan): void {
  last = next;
}
