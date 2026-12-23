export const ACTIVE_ACCOUNT_KEY = "active_account";
export const ACTIVE_ACCOUNT_EVENT = "active-account-changed";
export const ALL_ACCOUNTS_SENTINEL = "";

// Last account seen in this window, so a page mounting later asks for the right one at once
let lastAccount: string = ALL_ACCOUNTS_SENTINEL;

export function getLastAccount(): string {
  return lastAccount;
}

export function applyAccount(puuid: string): void {
  lastAccount = puuid;
}

export function broadcastActiveAccount(puuid: string): void {
  applyAccount(puuid);
  window.dispatchEvent(new CustomEvent(ACTIVE_ACCOUNT_EVENT, { detail: puuid }));
}
