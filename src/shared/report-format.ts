// Diagnostic reports: what may leave the computer is cleaned here, so a check can pin it down.

export const REPORT_MAX_BYTES = 100 * 1024;
export const ERROR_REPORT_GAP_MS = 2 * 60 * 60 * 1000;

// Logs hold ids already redacted (log-format redact); this removes the Windows user name, any Name#TAG and game ids
export function sanitizeLog(text: string): string {
  return (
    text
      // A duplicate React key can be a player's name; one without letters is kept
      .replace(/(same key, `)[^`]*\p{L}[^`]*`/gu, "$1<key>`")
      .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/"'\r\n]+/gi, "%USER%")
      // Folders outside Users can carry a name too; only a file name is kept
      .replace(
        /\b[A-Za-z]:[\\/]+(?:[^\\/"'\r\n:]+[\\/]+)*([^\\/"'\r\n:\s]+\.\w+)?[^\\/"'\r\n:\s]*/g,
        (_path, file?: string) => (file ? `%DIR%/${file}` : "%DIR%"),
      )
      // A network share names a computer and often a person: only a file name is kept
      .replace(
        /\\\\[^\\/"\x27\r\n:\s]+\\(?:[^\\/"\x27\r\n:]+\\)*([^\\/"\x27\r\n:\s]+\.\w+)?[^\\/"\x27\r\n:\s]*/g,
        (_path, file?: string) => (file ? `%DIR%/${file}` : "%DIR%"),
      )
      // After a quote, = or : the whole name is known too
      .replace(
        /(["\x27=:]\s*)[^#"\x27\r\n=:]{3,16}#[\p{L}\p{N}]{3,5}(?![\p{L}\p{N}_])/gu,
        "$1<riot-id>",
      )
      // In brackets the whole name is known, spaces included
      .replace(/\([^()#\r\n]{3,16}#[\p{L}\p{N}]{3,5}\)/gu, "(<riot-id>)")
      .replace(/[^\s#"'<>[\]]{3,16}#[\p{L}\p{N}]{3,5}(?![\p{L}\p{N}_])/gu, "<riot-id>")
      .replace(/(?<![\d.])\d{8,11}(?!\d|\.\d)/g, "<game>")
  );
}

// Expected failures that say nothing about a fault: icon downloads and Node deprecation notes
export const isNoise = (message: string): boolean =>
  /\[dragon-assets\] (\d{3} after|failed after|retrying )|DeprecationWarning/.test(message);

// Drops whole entries: a line without a date belongs to the entry above it
export function dropNoise(text: string): string {
  let keep = true;
  return text
    .split("\n")
    .filter((line) => {
      if (/^\d{4}-\d\d-\d\d /.test(line)) keep = !isNoise(line);
      return keep;
    })
    .join("\n");
}

// Keeps a report readable: a stack shows its first frames, an entry said again in a row is counted
export function compactLog(text: string): string {
  const entries: string[][] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    if (/^\d{4}-\d\d-\d\d /.test(line) || entries.length === 0) entries.push([line]);
    else entries[entries.length - 1].push(line);
  }
  const out: string[] = [];
  let previous = "";
  let repeats = 0;
  let lastAt = "";
  const flush = () => {
    if (repeats) out.push(`    (repeated ${repeats} more times, last at ${lastAt})`);
    repeats = 0;
  };
  for (const entry of entries) {
    // Without the 20 characters of date and time
    const said = entry.join("\n").slice(20);
    if (said && said === previous) {
      repeats++;
      lastAt = entry[0].slice(0, 19);
      continue;
    }
    flush();
    previous = said;
    let frames = 0;
    for (const line of entry) {
      if (/^\s+at /.test(line) && ++frames > 3) continue;
      // Where the app is installed says nothing; the path inside it does
      out.push(line.replace(/(%USER%|%DIR%)[^()"']*?app\.asar[\\/]/g, "app/"));
    }
    if (frames > 3) out.push(`    ... ${frames - 3} more frames`);
  }
  flush();
  return out.join("\n");
}

// Keeps the newest lines that fit, whole
export function tailLines(text: string, maxBytes: number): string {
  const lines = text.split("\n");
  const kept: string[] = [];
  let size = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    size += Buffer.byteLength(lines[i]) + 1;
    if (size > maxBytes) break;
    kept.unshift(lines[i]);
  }
  return kept.join("\n");
}

// A report after an error goes out at most once in the gap
export const errorReportDue = (lastSentAt: number, now: number): boolean =>
  now - lastSentAt >= ERROR_REPORT_GAP_MS;
