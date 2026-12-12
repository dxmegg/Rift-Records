import { useEffect, useState } from "react";
import { countText, motionOff } from "../lib/motion";

// The value counts up once when it appears. Text with no single number (times, "3 / 4") stays still.
export function CountUp({ value }: { value: string | number }) {
  const [progress, setProgress] = useState(() => (motionOff() ? 1 : 0));
  useEffect(() => {
    if (motionOff()) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = Math.min(1, Math.max(0, (now - start) / 500));
      setProgress(1 - (1 - k) ** 3);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return countText(String(value), progress);
}
