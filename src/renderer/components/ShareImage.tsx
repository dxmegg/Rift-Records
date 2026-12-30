import { useRef, useState, type ReactNode } from "react";
import { ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { MATCH_PNG_BORDER } from "../../shared/match-png";
import { FilterChip } from "./FilterChip";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

// A button that opens a preview card to copy or save as an image.
// `names` adds the switch for other players' names, which stay hidden until it is turned on.
export function ShareImage({
  names = false,
  savePng = false,
  className = "",
  children,
}: {
  names?: boolean;
  savePng?: boolean;
  className?: string;
  children: (showNames: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const title = savePng ? "Export match card" : "Copy as image";
  const copy = async () => {
    if (!card.current) return;
    const { x, y, width, height } = card.current.getBoundingClientRect();
    const copied = await window.api.copyImage({ x, y, width, height }).catch(() => false);
    if (copied) toast("Image copied to the clipboard");
    else toast("The image could not be copied");
  };
  const save = async () => {
    const preview = card.current;
    if (!preview || saving) return;
    setError("");
    setSaving(true);
    const color = crypto.getRandomValues(new Uint32Array(1))[0] & 0xffffff;
    preview.style.outline = `${MATCH_PNG_BORDER}px solid #${color.toString(16).padStart(6, "0")}`;
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      // Clearing a previous error can move the centered preview before capture.
      const { x, y, width, height, bottom, right } = preview.getBoundingClientRect();
      const dialog = preview.closest('[data-slot="dialog-content"]')?.getBoundingClientRect();
      if (
        !dialog ||
        x - MATCH_PNG_BORDER < Math.max(0, dialog.left) ||
        y - MATCH_PNG_BORDER < Math.max(0, dialog.top) ||
        right + MATCH_PNG_BORDER > Math.min(window.innerWidth, dialog.right) ||
        bottom + MATCH_PNG_BORDER > Math.min(window.innerHeight, dialog.bottom)
      ) {
        setError("Enlarge the window or reduce zoom so the entire card is visible.");
        return;
      }
      const result = await window.api.saveMatchPng({
        x: x - MATCH_PNG_BORDER,
        y: y - MATCH_PNG_BORDER,
        width: width + 2 * MATCH_PNG_BORDER,
        height: height + 2 * MATCH_PNG_BORDER,
        color,
      });
      if (result === "saved") toast("Match card saved");
      if (result === "failed") setError("The PNG could not be saved.");
    } catch {
      setError("The PNG could not be saved.");
    } finally {
      preview.style.removeProperty("outline");
      setSaving(false);
    }
  };
  return (
    <>
      <FilterChip
        className={className}
        icon={<ImageIcon size={15} />}
        onClick={() => {
          setShowNames(false);
          setError("");
          setOpen(true);
        }}
      >
        {title}
      </FilterChip>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!saving) setOpen(next);
        }}
      >
        <DialogContent
          className={
            savePng
              ? "max-h-[calc(100dvh-2rem)] gap-2 overflow-y-auto p-4 sm:max-w-lg data-[state=open]:animate-none"
              : "w-[808px] sm:max-w-none"
          }
        >
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">
            {savePng ? "Riot IDs are hidden in the exported card." : "Preview of the copied image"}
          </DialogDescription>
          <div
            ref={card}
            className={`overflow-hidden bg-lol-dark text-lol-text ${savePng ? "pointer-events-none p-3" : "p-5"}`}
          >
            {children(!savePng && showNames)}
            <div className={`text-right text-caption text-fg-subtle ${savePng ? "mt-2" : "mt-4"}`}>
              Rift Records
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            {savePng && <span className="mr-auto text-caption">Riot IDs are hidden.</span>}
            {names && !savePng && (
              <FilterChip active={showNames} onClick={() => setShowNames(!showNames)}>
                Show other players' names
              </FilterChip>
            )}
            <Button
              type="button"
              disabled={saving}
              onClick={() => void (savePng ? save() : copy())}
            >
              {savePng ? (saving ? "Saving…" : "Save PNG") : "Copy image"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-caption text-lol-loss-text">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// The numbers row every card shares
export function ShareStats({ stats }: { stats: { label: string; value: ReactNode }[] }) {
  return (
    <div className="mt-4 flex gap-2">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0 flex-1 rounded-tile bg-lol-card px-3 py-2">
          <div className="text-caption text-lol-text">{stat.label}</div>
          <div className="text-title font-bold tabular-nums text-lol-text-bright">{stat.value}</div>
        </div>
      ))}
    </div>
  );
}
