import { useEffect, useState, type FormEvent } from "react";
import {
  MAX_MATCH_NOTE,
  MAX_MATCH_TAG_LENGTH,
  MAX_MATCH_TAGS,
  parseMatchAnnotations,
  type MatchAnnotations,
} from "../../shared/match-annotations";
import { invalidateIpcResource } from "../hooks/useIpc";
import { invalidateMatchPages } from "../hooks/useMatches";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

export function MatchAnnotationsEdit({ gameId }: { gameId: number }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<{ note: string; tagText: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    window.api.getMatchAnnotations(gameId).then(
      ({ note, tags }: MatchAnnotations) => {
        if (active) setValues({ note, tagText: tags.join(", ") });
      },
      () => {
        if (active) setError("Could not load notes and tags. Reopen this panel to try again.");
      },
    );
    return () => {
      active = false;
    };
  }, [gameId, open]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!values || saving) return;
    const annotations = parseMatchAnnotations({
      note: values.note,
      tags: values.tagText
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    });
    if (!annotations) {
      setError(
        `Use up to ${MAX_MATCH_TAGS} tags with at most ${MAX_MATCH_TAG_LENGTH} characters each.`,
      );
      return;
    }
    setSaving(true);
    setError("");
    try {
      await window.api.saveMatchAnnotations(gameId, annotations);
      invalidateMatchPages();
      for (const resource of ["match-history-summary", "match-history-tags"])
        invalidateIpcResource(resource);
      setOpen(false);
    } catch {
      setError("Could not save notes and tags. Your edits are still here.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        type="button"
        onClick={() => {
          setValues(null);
          setError("");
          setOpen(true);
        }}
      >
        Notes and tags
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!saving) setOpen(next);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogTitle>Notes and tags</DialogTitle>
          <DialogDescription>Private to your match history and backups.</DialogDescription>
          {values ? (
            <form className="grid gap-3" onSubmit={(event) => void save(event)}>
              <label className="grid gap-1">
                Note
                <textarea
                  className="min-h-28 rounded-item border border-line bg-lol-card p-2"
                  maxLength={MAX_MATCH_NOTE}
                  value={values.note}
                  readOnly={saving}
                  onChange={(event) => setValues({ ...values, note: event.target.value })}
                />
              </label>
              <label className="grid gap-1">
                Tags
                <input
                  className="rounded-item border border-line bg-lol-card p-2"
                  value={values.tagText}
                  maxLength={MAX_MATCH_TAGS * (MAX_MATCH_TAG_LENGTH + 2)}
                  readOnly={saving}
                  onChange={(event) => setValues({ ...values, tagText: event.target.value })}
                />
                <span className="text-caption text-lol-text">
                  Separate tags with commas. Up to {MAX_MATCH_TAGS} tags.
                </span>
              </label>
              <Button type="submit" className="justify-self-end" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </form>
          ) : (
            !error && <p role="status">Loading notes and tags…</p>
          )}
          {error && (
            <p role="alert" className="text-lol-loss-text">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
