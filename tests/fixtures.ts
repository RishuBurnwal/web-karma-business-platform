import { test as base, expect } from "@playwright/test";

// Historical mutation cases remain as specifications and cannot execute against live data.
export const test = base.extend<{ liveDataGuard: void }>({
  liveDataGuard: [
    async () => {
      throw new Error(
        "Mutation fixtures are disabled for this live-only project. Run tests/live instead.",
      );
    },
    { auto: true },
  ],
});
export { expect };
