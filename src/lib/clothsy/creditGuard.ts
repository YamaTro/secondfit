import type { ClothsyMode } from "./types";

interface RateWindow {
  timestamps: number[];
}

interface DailyCounter {
  utcDate: string;
  count: number;
}

interface CreditGuardStore {
  ipWindows: Map<string, RateWindow>;
  dailyLive: DailyCounter;
}

const globalForGuard = globalThis as unknown as {
  __secondfitCreditGuard?: CreditGuardStore;
};

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getGuardStore(): CreditGuardStore {
  if (!globalForGuard.__secondfitCreditGuard) {
    globalForGuard.__secondfitCreditGuard = {
      ipWindows: new Map(),
      dailyLive: {
        utcDate: getUtcDateKey(),
        count: 0,
      },
    };
  }
  return globalForGuard.__secondfitCreditGuard;
}

export function getDailyLiveLimit(): number {
  const raw = process.env.DAILY_LIVE_LIMIT;
  const parsed = raw ? Number.parseInt(raw, 10) : 50;
  if (!Number.isFinite(parsed) || parsed < 1) return 50;
  return parsed;
}

export function getDailyLiveUsage(): { used: number; limit: number } {
  const store = getGuardStore();
  const today = getUtcDateKey();
  if (store.dailyLive.utcDate !== today) {
    store.dailyLive = { utcDate: today, count: 0 };
  }
  return {
    used: store.dailyLive.count,
    limit: getDailyLiveLimit(),
  };
}

export function checkPerIpRateLimit(
  ip: string,
  mode: ClothsyMode
): { allowed: boolean; retryAfterSec?: number } {
  const store = getGuardStore();
  const now = Date.now();
  const windowMs = 10 * 60 * 1000; // 10 minutes
  const maxRequests = mode === "live" ? 12 : 40;

  const existing = store.ipWindows.get(ip) ?? { timestamps: [] };
  existing.timestamps = existing.timestamps.filter((t) => now - t < windowMs);

  if (existing.timestamps.length >= maxRequests) {
    const oldest = existing.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.ipWindows.set(ip, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.timestamps.push(now);
  store.ipWindows.set(ip, existing);
  return { allowed: true };
}

export function checkAndReserveDailyLiveCredit(): {
  allowed: boolean;
  used: number;
  limit: number;
} {
  const store = getGuardStore();
  const today = getUtcDateKey();
  if (store.dailyLive.utcDate !== today) {
    store.dailyLive = { utcDate: today, count: 0 };
  }
  const limit = getDailyLiveLimit();
  if (store.dailyLive.count >= limit) {
    return { allowed: false, used: store.dailyLive.count, limit };
  }
  store.dailyLive.count += 1;
  return { allowed: true, used: store.dailyLive.count, limit };
}

export function refundDailyLiveCredit(): void {
  const store = getGuardStore();
  const today = getUtcDateKey();
  if (store.dailyLive.utcDate === today && store.dailyLive.count > 0) {
    store.dailyLive.count -= 1;
  }
}
