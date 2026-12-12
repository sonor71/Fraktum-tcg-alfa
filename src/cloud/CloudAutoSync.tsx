import { useEffect } from "react";
import { SERVER_ECONOMY_ENABLED } from "../game/economyMode";
import { refreshServerEconomy, setEconomyUser } from "../services/serverEconomy";
import {
  CLOUD_AUTOSYNC_CHANGED_EVENT, CLOUD_PREFERENCES_PULLED_EVENT, createLocalSaveData, forgetCloudSaveRevision, getCloudAuthState,
  isCloudAutoSyncEnabled, onCloudAuthStateChange, pullCloudSaveToLocal, pushLocalSaveToCloud,
} from "../services/fraktumCloudSync";
import { useGameStore } from "../useGameStore";

export function CloudAutoSync() {
  useEffect(() => {
    if (!SERVER_ECONOMY_ENABLED) return;
    let mounted = true;
    let userId: string | null = null;
    let accountGeneration = 0;
    let authEvents = 0;
    let baseline: string | undefined;
    let writing = false;
    let timer: number | undefined;

    function savedPreferences() {
      return JSON.stringify(createLocalSaveData().state);
    }

    function scheduleWrite() {
      window.clearTimeout(timer);
      if (!userId || !baseline || writing || !isCloudAutoSyncEnabled() || savedPreferences() === baseline) return;
      timer = window.setTimeout(async () => {
        const currentGeneration = accountGeneration;
        writing = true;
        try {
          const { saveData } = await pushLocalSaveToCloud();
          if (accountGeneration === currentGeneration) baseline = JSON.stringify(saveData.state);
        } catch (error) {
          if (accountGeneration === currentGeneration) baseline = undefined;
          console.warn("[FRAKTUM] Cloud preference write stopped:", error);
        } finally {
          if (accountGeneration === currentGeneration) {
            writing = false;
            scheduleWrite();
          }
        }
      }, 1600);
    }

    async function switchAccount(next: string | null) {
      if (!mounted || next === userId) return;
      forgetCloudSaveRevision(userId);
      window.clearTimeout(timer);
      baseline = undefined;
      writing = false;
      userId = next;
      const currentGeneration = ++accountGeneration;
      setEconomyUser(next);
      if (!next) return;
      try {
        await pullCloudSaveToLocal();
        if (mounted && accountGeneration === currentGeneration) baseline = savedPreferences();
      } catch (error) {
        console.warn("[FRAKTUM] Could not restore the server profile:", error);
      }
    }

    function rememberPreferences() {
      if (userId) baseline = savedPreferences();
    }

    function refresh() {
      if (userId) void refreshServerEconomy().catch((error: unknown) => {
        console.warn("[FRAKTUM] Could not refresh economy:", error);
      });
    }

    const unsubscribeAuth = onCloudAuthStateChange((user) => {
      authEvents++;
      void switchAccount(user?.id ?? null);
    });
    const initialEvents = authEvents;
    void getCloudAuthState().then(({ user }) => {
      if (authEvents === initialEvents) return switchAccount(user?.id ?? null);
    }).catch((error: unknown) => console.warn("[FRAKTUM] Could not restore auth:", error));

    const unsubscribeStore = useGameStore.subscribe(scheduleWrite);
    window.addEventListener("focus", refresh);
    window.addEventListener(CLOUD_PREFERENCES_PULLED_EVENT, rememberPreferences);
    window.addEventListener(CLOUD_AUTOSYNC_CHANGED_EVENT, scheduleWrite);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30_000);
    return () => {
      mounted = false;
      accountGeneration++;
      window.clearInterval(interval);
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(CLOUD_PREFERENCES_PULLED_EVENT, rememberPreferences);
      window.removeEventListener(CLOUD_AUTOSYNC_CHANGED_EVENT, scheduleWrite);
      unsubscribeStore();
      unsubscribeAuth();
      setEconomyUser(null);
      forgetCloudSaveRevision(userId);
    };
  }, []);

  return null;
}
