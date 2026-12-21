import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The DESIGN.md type scale and radii (global.css @theme): without this, twMerge reads text-label as a colour and drops it
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["label", "caption", "body", "title", "section", "headline", "display"],
      radius: ["item", "tile", "card", "inner", "panel", "nav", "app"],
    },
  },
});

// Class-name helper used by the shadcn/ui components
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
