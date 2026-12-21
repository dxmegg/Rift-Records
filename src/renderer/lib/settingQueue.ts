// Debounced saves of one entry each inside a JSON object kept in a single setting. One write at a
// time: overlapping read-modify-writes would drop each other's entries.
export function createEntrySaver<T>(
  read: () => Promise<Record<string, T>>,
  write: (all: Record<string, T>) => Promise<void>,
  delay = 300,
) {
  // Entries not yet written; a null value removes the entry
  const unsaved = new Map<string, { value: T | null; timer: ReturnType<typeof setTimeout> }>();
  let writes: Promise<void> = Promise.resolve();

  function save(key: string, value: T | null) {
    clearTimeout(unsaved.get(key)?.timer);
    // Sliders fire continuously, so only the settled value is written
    const timer = setTimeout(() => {
      writes = writes
        .then(async () => {
          const all = await read();
          if (value) all[key] = value;
          else delete all[key];
          await write(all);
          if (unsaved.get(key)?.timer === timer) unsaved.delete(key);
        })
        // A failed write must not block the ones queued after it
        .catch((error: unknown) => console.error("Could not save", key, error));
    }, delay);
    unsaved.set(key, { value, timer });
  }

  return { save, waiting: (key: string) => unsaved.get(key) };
}
