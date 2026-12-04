import type { BackupVerify } from "../../shared/api";

// The last backup verified in this session, for the Database Manager's home card
let last: BackupVerify | null = null;

export const getLastBackupCheck = () => last;

export function setLastBackupCheck(next: BackupVerify): void {
  last = next;
}
