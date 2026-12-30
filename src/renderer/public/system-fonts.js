if (typeof document !== "undefined") {
  try {
    new Worker(document.currentScript.src);
  } catch {
    // Blink resolves the fallback fonts during layout if the worker is unavailable.
  }
} else {
  try {
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    if (context) {
      // Prime the Windows fallback lookups and the weights used in the initial shell.
      for (const family of ["sans-serif", "Sans"]) {
        context.font = `14px "${family}"`;
        context.measureText("A");
      }
      for (const weight of [400, 500, 540, 600, 650, 700, 800]) {
        context.font = `${weight} 14px Arial`;
        context.measureText("A");
      }
    }
  } finally {
    self.close();
  }
}
