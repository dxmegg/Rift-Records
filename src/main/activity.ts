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

export async function tracked<T>(work: Promise<T>): Promise<T> {
  if (count++ === 0) listener(true);
  try {
    return await work;
  } finally {
    if (--count === 0) listener(false);
  }
}
