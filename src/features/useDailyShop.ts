import { useEffect, useState } from "react";
import { fetchDailyShop, type DailyShop } from "./socialApi";

type Clock = { shop: DailyShop; readAt: number };

export function formatShopCountdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

export function remainingShopTime(clock: Clock, monotonicNow: number) {
  return Date.parse(clock.shop.ends_at) - Date.parse(clock.shop.server_now) - (monotonicNow - clock.readAt);
}

export function useDailyShop() {
  const [retry, setRetry] = useState(0);
  const [stamp, setStamp] = useState<Clock>();
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let running = false;
    let clock: Clock | undefined;
    let nextAttempt = 0;
    async function refresh() {
      if (!active || running) return;
      running = true;
      const requestStart = performance.now();
      nextAttempt = requestStart + 10_000;
      try {
        const shop = await fetchDailyShop();
        if (!active) return;
        const now = performance.now();
        clock = { shop, readAt: (requestStart + now) / 2 };
        nextAttempt = 0;
        setStamp(clock);
        setRemaining(remainingShopTime(clock, now));
        setError("");
      } catch (failure) {
        if (active) {
          clock = undefined;
          setStamp(undefined);
          setRemaining(0);
          setError(failure instanceof Error ? failure.message : "Ежедневная витрина недоступна.");
        }
      } finally { running = false; }
    }
    const tick = () => {
      const now = performance.now();
      if (clock) {
        const rest = remainingShopTime(clock, now);
        setRemaining(rest);
        if (rest > 0) return;
      }
      if (now >= nextAttempt) void refresh();
    };
    void refresh();
    const timer = window.setInterval(tick, 500);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [retry]);
  return { shop: stamp?.shop, remaining, error, refresh: () => setRetry(n => n + 1) };
}
