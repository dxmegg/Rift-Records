import { useRef, useState, type ReactNode } from "react";
import { ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { FilterChip } from "./FilterChip";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Button } from "./ui/button";

// A button that opens a preview card and copies exactly that card as an image.
// `names` adds the switch for other players' names, which stay hidden until it is turned on.
export function ShareImage({
  names = false,
  className = "",
  children,
}: {
  names?: boolean;
  className?: string;
  children: (showNames: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [showNames, setShowNames] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const copy = async () => {
    if (!card.current) return;
    const { x, y, width, height } = card.current.getBoundingClientRect();
    const copied = await window.api.copyImage({ x, y, width, height }).catch(() => false);
    if (copied) toast("Image copied to the clipboard");
    else toast("The image could not be copied");
  };
  return (
    <>
      <FilterChip
        className={className}
        icon={<ImageIcon size={15} />}
        onClick={() => {
          setShowNames(false);
          setOpen(true);
        }}
      >
        Copy as image
      </FilterChip>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[808px] sm:max-w-none">
          <DialogTitle>Copy as image</DialogTitle>
          <DialogDescription className="sr-only">Preview of the copied image</DialogDescription>
          <div ref={card} className="overflow-hidden bg-lol-dark p-5 text-lol-text">
            {children(showNames)}
            <div className="mt-4 text-right text-caption text-fg-subtle">Rift Records</div>
          </div>
          <div className="flex items-center justify-end gap-2">
            {names && (
              <FilterChip active={showNames} onClick={() => setShowNames(!showNames)}>
                Show other players' names
              </FilterChip>
            )}
            <Button type="button" onClick={() => void copy()}>
              Copy image
            </Button>
          </div>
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
