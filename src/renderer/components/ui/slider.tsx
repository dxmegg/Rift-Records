import { Slider as SliderPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

// One-value slider drawn by the app, in place of the browser's range input
export function Slider({
  value,
  onChange,
  min,
  max,
  step = 1,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  className?: string;
}) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      onValueChange={([next]) => onChange(next)}
      min={min}
      max={max}
      step={step}
      className={cn(
        "relative flex h-4 w-full cursor-pointer touch-none select-none items-center",
        className,
      )}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-white/15">
        <SliderPrimitive.Range className="absolute h-full bg-[var(--theme-crimson)]" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block size-3.5 rounded-full bg-lol-text-bright" />
    </SliderPrimitive.Root>
  );
}
