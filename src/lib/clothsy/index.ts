import { LiveProvider } from "./liveProvider";
import { MockProvider } from "./mockProvider";
import type { ClothsyMode, TryOnProvider } from "./types";

const mockProviderSingleton = new MockProvider();
const liveProviderSingleton = new LiveProvider();

/**
 * Resolves the active Clothsy provider mode.
 * - CLOTHSY_MODE=mock -> always mock
 * - CLOTHSY_MODE=live -> live if CLOTHSY_API_KEY is set, otherwise safely falls back to mock
 * - CLOTHSY_MODE unset -> live if CLOTHSY_API_KEY is set, otherwise mock (zero-env default)
 */
export function resolveClothsyMode(): ClothsyMode {
  const configured = process.env.CLOTHSY_MODE?.trim().toLowerCase();
  const hasKey = Boolean(process.env.CLOTHSY_API_KEY?.trim());

  if (configured === "mock") {
    return "mock";
  }
  if (configured === "live") {
    return hasKey ? "live" : "mock";
  }
  return hasKey ? "live" : "mock";
}

export function getTryOnProvider(): TryOnProvider {
  const mode = resolveClothsyMode();
  return mode === "live" ? liveProviderSingleton : mockProviderSingleton;
}

export * from "./types";
export * from "./cache";
export * from "./creditGuard";
