import { useEffect, useState } from "react";
import { CircleHelp, Info, TriangleAlert } from "lucide-react";
import type { ConfirmRequest, ConfirmTone } from "../../shared/confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "./ui/dialog";
import { Button } from "./settings/parts";

const TONE_ICON: Record<ConfirmTone, { Icon: typeof Info; className: string }> = {
  question: { Icon: CircleHelp, className: "text-lol-crimson-bright" },
  warning: { Icon: TriangleAlert, className: "text-lol-loss-text" },
  info: { Icon: Info, className: "text-lol-assist" },
};

// Shows the questions the main process asks (backup first, storage folders), one at a time
export function ConfirmHost() {
  const [queue, setQueue] = useState<ConfirmRequest[]>([]);

  useEffect(() => {
    const off = window.api.onConfirmAsk((request) => setQueue((q) => [...q, request]));
    window.api.confirmReady();
    return off;
  }, []);

  const current = queue[0];
  const answer = (response: number) => {
    if (!current) return;
    setQueue((q) => q.slice(1));
    void window.api.answerConfirm(current.id, response);
  };

  if (!current) return null;
  const { Icon, className } = TONE_ICON[current.tone];
  return (
    <Dialog open onOpenChange={(open) => !open && answer(current.cancelId)}>
      <DialogContent
        key={current.id}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement)
            event.currentTarget.querySelector<HTMLElement>("[data-confirm-default]")?.focus();
        }}
      >
        <DialogTitle className="flex items-center gap-2 pr-6 text-title text-lol-text-bright">
          <Icon className={`size-5 shrink-0 ${className}`} aria-hidden />
          {current.message}
        </DialogTitle>
        {/* Radix warns about a dialog without a description, so an empty one stays */}
        <DialogDescription className="text-lol-text">{current.detail ?? ""}</DialogDescription>
        <DialogFooter>
          {current.buttons.map((label, index) => (
            <Button
              key={label}
              variant={index === current.defaultId ? "primary" : "subtle"}
              data-confirm-default={index === current.defaultId ? "" : undefined}
              onClick={() => answer(index)}
            >
              {label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
