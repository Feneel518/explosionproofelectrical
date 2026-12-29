/** Starts each save after the one in progress, so no change is skipped and versions stay in order. */
export function oneAtATime() {
  let running: Promise<unknown> | null = null;
  return async function run<T>(save: () => Promise<T>): Promise<T> {
    while (running) await running.catch(() => undefined);
    const current = save();
    running = current;
    try {
      return await current;
    } finally {
      if (running === current) running = null;
    }
  };
}
