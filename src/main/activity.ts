// Work outside the job engine that the window shows as going on: backups, export, import, restore.
// No Electron import, so the database tests can load the code that uses it.
let count = 0;
let listener: (busy: boolean) => void = () => {};

export function onBusyChange(next: (busy: boolean) => void): void {
  listener = next;
}

export function isBusy(): boolean {
  return count > 0;
}

// The import, restore or folder move under way: other writers and the League sync wait for it
let transfer: "Import" | "Restore" | "Folder move" | null = null;

export function setTransfer(next: typeof transfer): void {
  transfer = next;
}

export function currentTransfer(): typeof transfer {
  return transfer;
}

export async function tracked<T>(work: Promise<T>): Promise<T> {
  if (count++ === 0) listener(true);
  try {
    return await work;
  } finally {
    if (--count === 0) listener(false);
  }
}
