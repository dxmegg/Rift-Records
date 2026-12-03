// Questions waiting for an answer from a window. No Electron, so a script can test it; ./confirm connects it.
import type { ConfirmOptions, ConfirmRequest } from "../shared/confirm";

type Pending = {
  target: number;
  cancelId: number;
  buttons: number;
  resolve(response: number): void;
};

export function createConfirmRegistry() {
  let nextId = 1;
  const waiting = new Map<number, Pending>();

  return {
    // target is the id of the window's webContents
    ask(
      target: number,
      options: ConfirmOptions,
    ): { request: ConfirmRequest; answer: Promise<number> } {
      const request: ConfirmRequest = { ...options, id: nextId++ };
      const answer = new Promise<number>((resolve) => {
        waiting.set(request.id, {
          target,
          cancelId: options.cancelId,
          buttons: options.buttons.length,
          resolve,
        });
      });
      return { request, answer };
    },
    // Anything but a button's index counts as cancel; false when the question is no longer waiting
    answer(id: number, response: number): boolean {
      const entry = waiting.get(id);
      if (!entry) return false;
      waiting.delete(id);
      const valid = Number.isInteger(response) && response >= 0 && response < entry.buttons;
      entry.resolve(valid ? response : entry.cancelId);
      return true;
    },
    // The window closed or reloaded: its questions can no longer be answered
    cancelAll(target: number): void {
      for (const [id, entry] of waiting) {
        if (entry.target !== target) continue;
        waiting.delete(id);
        entry.resolve(entry.cancelId);
      }
    },
    pending(): number {
      return waiting.size;
    },
  };
}
