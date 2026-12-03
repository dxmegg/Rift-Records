import type { MissingDataScan } from "../../shared/api";

// The last scan of this session, with what it was run on, so the scanner and the Database Manager
// page show it again, say what it was for, and recheck one check on the same choice
export type LastScan = {
  scan: MissingDataScan;
  everyAccount: boolean;
  // The queue picked on the page, before the top bar's mode applies
  queue: number | undefined;
  scope: string;
  request: { puuid: string | null; queue: number | undefined };
};

let last: LastScan | null = null;

export const getLastScan = () => last;

export function setLastScan(next: LastScan): void {
  last = next;
}
