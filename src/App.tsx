import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import { Auth } from "./components/Auth";
import { BrandMark } from "./components/Brand";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Nav, type Tab } from "./components/Nav";
import { getTabDocumentTitle } from "./lib/tabs";
import { GlobalHotkeys } from "./components/GlobalHotkeys";
import { APP_NAME } from "./lib/brand";

const loadCombinedView = () => import("./components/home/CombinedView");
const loadTodayView = () => import("./components/schedule/TodayView");
const loadTodosView = () => import("./components/todos/TodosView");
const loadPomoView = () => import("./components/pomo/PomoView");
const loadExamsView = () => import("./components/exams/ExamsView");
const loadSettingsView = () => import("./components/SettingsView");

const TAB_PREFETCH: Record<Tab, () => Promise<unknown>> = {
  combined: loadCombinedView,
  today: loadTodayView,
  todos: loadTodosView,
  focus: loadPomoView,
  exams: loadExamsView,
  settings: loadSettingsView,
};

const CombinedView = lazy(() =>
  loadCombinedView().then((module) => ({
    default: module.CombinedView,
  })),
);
const TodayView = lazy(() =>
  loadTodayView().then((module) => ({
    default: module.TodayView,
  })),
);
const TodosView = lazy(() =>
  loadTodosView().then((module) => ({
    default: module.TodosView,
  })),
);
const PomoView = lazy(() =>
  loadPomoView().then((module) => ({
    default: module.PomoView,
  })),
);
const ExamsView = lazy(() =>
  loadExamsView().then((module) => ({
    default: module.ExamsView,
  })),
);
const SettingsView = lazy(() =>
  loadSettingsView().then((module) => ({
    default: module.SettingsView,
  })),
);
import { FloatingPomo } from "./components/pomo/FloatingPomo";
import { SplashScreen } from "./components/pomo/SplashScreen";
import {
  getTimerInstance,
  stopTimer,
  persist,
  restoreTimer,
  clearTimer,
  subscribeToTimerChanges,
  notifyTimerChange,
  useTimerTick,
  setLastSavedSession,
  attachLastSavedSessionId,
  type LastSavedSession,
} from "./components/pomo/timerState";
import { startPomoForTask, type StartableTask } from "./components/pomo/startForTask";
import { initTimerLeadership, isTimerOwner } from "./components/pomo/timerLeader";
import { notifyPhaseComplete } from "./components/pomo/notifications";
import { useAddPomoSession } from "./data/usePomoSessions";
import { useTodos } from "./data/useTodos";
import { usePreferences } from "./data/preferencesStore";
import { formatLocalYmd } from "./lib/date";
import { formatClock } from "./lib/duration";
import { navigateToScheduleDate, useHashTab } from "./hooks/useHashTab";
import { useTodayLocal } from "./hooks/useTodayLocal";
import { GuestContext } from "./hooks/useGuestMode";
import { ToastProvider } from "./data/toast";
import { Spinner } from "./components/ui/Feedback";
import { useToast } from "./data/toastContext";
import { ConfirmProvider } from "./components/ui/confirm";
import { TaskModalsProvider } from "./components/tasks/TaskModals";
import { GuestImportPrompt } from "./components/settings/GuestImportPrompt";

const GUEST_ACTIVE_KEY = "unitrack:guest:active";

function readGuestActive(): boolean {
  try {
    return localStorage.getItem(GUEST_ACTIVE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeGuestActive(active: boolean): void {
  try {
    if (active) localStorage.setItem(GUEST_ACTIVE_KEY, "1");
    else localStorage.removeItem(GUEST_ACTIVE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function TimerOverlays({
  activeTab,
  onNavigateFocus,
  onSplashSkip,
}: {
  activeTab: Tab;
  onNavigateFocus: () => void;
  onSplashSkip: () => void;
}) {
  useTimerTick();
  const timer = getTimerInstance();
  const showFloating = activeTab !== "focus" && Boolean(timer?.isRunning);

  // Keep the browser tab title updated with the live countdown/stopwatch while
  // active, and restore the tab title when stopped.
  useEffect(() => {
    if (!timer || (!timer.isRunning && !timer.isInSplash())) {
      document.title = getTabDocumentTitle(activeTab);
      return;
    }
    if (timer.isInSplash()) {
      const label = timer.splashLabel === "BREAK TIME" ? "Break time!" : "Back to work!";
      document.title = `${label} · ${APP_NAME}`;
      return;
    }
    if (timer.isPaused) {
      document.title = `Paused · ${APP_NAME}`;
      return;
    }
    const seconds =
      timer.mode === "stopwatch" ? timer.getElapsedSeconds() : timer.getTimeLeft();
    const phaseLabel =
      timer.mode === "stopwatch"
        ? timer.topic || "Focus"
        : timer.phase?.type === "break"
          ? "Break"
          : timer.topic || "Focus";
    document.title = `${formatClock(seconds)} · ${phaseLabel} · ${APP_NAME}`;
  });

  return (
    <>
      {showFloating && timer && (
        <FloatingPomo timer={timer} onNavigate={onNavigateFocus} />
      )}
      {timer?.isInSplash() && <SplashScreen onSkip={onSplashSkip} />}
    </>
  );
}

function MainApp({ isGuest, onNavigateToAuth }: { isGuest: boolean; onNavigateToAuth: () => void }) {
  return (
    <GuestContext.Provider value={{ isGuest }}>
      <MainAppBody isGuest={isGuest} onNavigateToAuth={onNavigateToAuth} />
    </GuestContext.Provider>
  );
}

function MainAppBody({
  isGuest,
  onNavigateToAuth,
}: {
  isGuest: boolean;
  onNavigateToAuth: () => void;
}) {
  const [activeTab, setActiveTab] = useHashTab();
  const { signOut } = useAuthActions();
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const [pomoImmersive, setPomoImmersive] = useState(false);
  const handlePomoImmersive = useCallback((value: boolean) => {
    setPomoImmersive(value);
  }, []);
  const hideBottomNav = activeTab === "focus" && pomoImmersive;

  const { push } = useToast();
  const prefs = usePreferences();
  const autoCatchup = prefs.autoCatchup;
  const lookbackDays = prefs.catchupLookbackDays;
  // Refreshes the whole tree at local midnight so date-labelled UI and the
  // daily catch-up pass roll over in a tab that is left open.
  const today = useTodayLocal();

  const todoData = useTodos({ includeCompleted: false });
  const todoBadge =
    todoData.todos?.filter((todo) => !todo.completed).length ?? 0;

  const viewer = useQuery(api.users.viewer, isGuest ? "skip" : {});
  const viewerId = viewer?.id;

  const addSession = useAddPomoSession();

  // Restore persisted timer on mount
  useEffect(() => {
    restoreTimer();
  }, []);

  // Elect a single owner tab to drive automatic completion / session saves,
  // releasing the lock on unmount/sign-out so other tabs are never starved.
  useEffect(() => {
    return initTimerLeadership(() => notifyTimerChange());
  }, []);

  // Keep in sync with timer changes made in other tabs
  useEffect(() => {
    return subscribeToTimerChanges((raw) => {
      if (raw === null) {
        clearTimer();
      } else {
        restoreTimer();
      }
    });
  }, []);

  const processMissed = useMutation(api.occurrences.processMissedEvents);
  useEffect(() => {
    if (isGuest || !viewerId || !autoCatchup) return;
    // Scoped per user so a second account in this browser still runs.
    const key = `unitrack:processed:${viewerId}:${today}`;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      // Storage unavailable: still try, idempotent server side.
    }
    let cancelled = false;
    processMissed({ today, lookbackDays })
      .then((created) => {
        if (cancelled) return;
        try {
          localStorage.setItem(key, "1");
        } catch {
          // Ignore storage failures
        }
        if (created > 0) {
          push(
            `${created} catch-up task${created === 1 ? "" : "s"} added`,
            "info",
          );
        }
      })
      .catch((err: unknown) => {
        console.warn("Failed to process missed events:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [processMissed, isGuest, viewerId, autoCatchup, lookbackDays, push, today]);

  const handleSignOut = async () => {
    // Stop any running timer so a different account cannot inherit it.
    clearTimer();
    writeGuestActive(false);
    // Drop cached account data so a different account can't briefly see it.
    try {
      for (const key of Object.keys(localStorage)) {
        if (
          key.startsWith("unitrack:todos:") ||
          key === "unitrack:pomo:sessions" ||
          key === "unitrack:modules" ||
          key === "unitrack:exams" ||
          key === "unitrack:planning" ||
          key.startsWith("unitrack:timetable:")
        ) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Storage may be unavailable.
    }
    try {
      await signOut();
    } catch (err) {
      console.warn("Sign out failed:", err);
      push("Couldn't sign out cleanly — please refresh.", "error");
    }
  };

  const handleStartPomo = useCallback(
    (task: StartableTask) => {
      // Don't clobber an in-progress cycle — just surface it.
      const timer = getTimerInstance();
      if (!timer?.isRunning && !timer?.isInSplash()) {
        startPomoForTask(task);
      }
      setActiveTab("focus");
      notifyTimerChange();
    },
    [setActiveTab],
  );

  const handleSplashSkip = useCallback(() => {
    const active = getTimerInstance();
    // Any tab may dismiss the splash (the work session was saved when the phase
    // completed), but only once: a second click or a synced tab must not skip
    // the phase that has just started.
    if (!active?.isInSplash()) return;
    if (active.exitSplash()) {
      persist();
    } else {
      stopTimer();
    }
  }, []);

  const handlePrefetchTab = useCallback((tab: Tab) => {
    void TAB_PREFETCH[tab]();
  }, []);

  // Pomo timer heartbeat — runs in a Dedicated Web Worker to resist background
  // tab throttling, with a main-thread fallback and visibilitychange resync.
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    const runTick = () => {
      const timer = getTimerInstance();
      if (!timer || !timer.isRunning || timer.isPaused) return;

      // Only the owner tab performs automatic completion + session saves, so
      // two tabs sharing the same timer can't double-save.
      if (isTimerOwner() && timer.isComplete()) {
        const finishedWork = timer.phase?.type === "work";
        if (finishedWork) {
          // Use the scheduled end time (clamped to now) so waking from sleep
          // logs the session on the day/time it actually finished.
          const completedAt =
            timer.endTime && timer.endTime.getTime() <= Date.now()
              ? timer.endTime
              : new Date();
          const topic = timer.topic || timer.taskName || "Work";
          const taskId = timer.phase?.taskId;
          const taskName = timer.phase?.taskName ?? timer.taskName;
          const subTaskId = timer.phase?.subTaskId;
          const subTaskName = timer.phase?.subTaskName;
          const minutes = timer.duration;
          const savedEntry: LastSavedSession = {
            sessionId: undefined,
            taskId,
            subTaskId,
            taskName: taskName || undefined,
            subTaskName,
            topic,
            minutes,
            completedAt: completedAt.getTime(),
          };
          setLastSavedSession(savedEntry);
          void addSession(
            formatLocalYmd(completedAt),
            completedAt.toTimeString().split(" ")[0],
            minutes,
            topic,
            { taskId, taskName, subTaskId, subTaskName },
          ).then((sessionId) => {
            if (sessionId) attachLastSavedSessionId(savedEntry, sessionId);
          });
          timer.addWorkMinutes(minutes);
        }
        timer.enterSplash();
        notifyPhaseComplete(
          finishedWork ? "Focus session complete" : "Break finished",
          finishedWork ? "Time to take a break." : "Ready for your next work block.",
        );
        // Persist the splash so other tabs (and a reload) stay in sync
        persist();
        return;
      }

      notifyTimerChange();
    };

    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("./components/pomo/timerTick.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = runTick;
      worker.postMessage({ command: "start", intervalMs: 250 });
    } catch {
      tickRef.current = setInterval(runTick, 250);
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        runTick();
        notifyTimerChange();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (worker) {
        worker.postMessage({ command: "stop" });
        worker.terminate();
      }
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
    };
  }, [addSession]);

  return (
    <TaskModalsProvider onStartPomo={handleStartPomo}>
      <GlobalHotkeys onTab={setActiveTab} />
      <GuestImportPrompt />
      <div className="h-dvh flex flex-col bg-cream">
        <Nav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onPrefetchTab={handlePrefetchTab}
          todoBadge={todoBadge}
          hideBottomNav={hideBottomNav}
        />

      {isGuest && !guestBannerDismissed && (
        <div className="sm:pl-14 flex items-center justify-between px-4 py-2 bg-rose-50 border-b border-rose-100 text-xs font-bold text-rose-500 flex-shrink-0">
          <span>
            {APP_NAME} guest mode — data stored in this browser only.
            <span className="hidden sm:inline"> Sign in to sync and import your timetable.</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigateToAuth}
              className="px-2 py-1 bg-rose-400 text-white rounded-lg text-[10px] hover:bg-rose-500"
            >
              Sign in
            </button>
            <button
              type="button"
              aria-label="Dismiss guest mode banner"
              onClick={() => setGuestBannerDismissed(true)}
              className="text-rose-300 hover:text-rose-400 text-lg leading-none"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div
        id="app-scroll-container"
        className={`flex-1 min-h-0 overflow-y-auto sm:pl-14 relative ${
          hideBottomNav ? "" : "pb-20 sm:pb-0"
        }`}
      >
        <Suspense fallback={<Spinner className="h-48" />}>
        {activeTab === "combined" && (
          <CombinedView
            onGoToTodos={() => setActiveTab("todos")}
            onGoToSchedule={() => setActiveTab("today")}
            onGoToPomo={() => setActiveTab("focus")}
            onGoToExams={() => setActiveTab("exams")}
            onStartPomo={handleStartPomo}
          />
        )}
        {activeTab === "today" && (
          <TodayView
            onGoToTodos={() => setActiveTab("todos")}
            onGoToExams={() => setActiveTab("exams")}
            onStartPomo={handleStartPomo}
          />
        )}
        {activeTab === "todos" && (
          <TodosView
            onStartPomo={handleStartPomo}
            onGoToExams={() => setActiveTab("exams")}
          />
        )}
        {activeTab === "focus" && (
          <PomoView
            onGoToTodos={() => setActiveTab("todos")}
            onImmersiveChange={handlePomoImmersive}
          />
        )}
        {activeTab === "exams" && (
          <ExamsView
            onGoToScheduleDate={(date) => {
              navigateToScheduleDate(date);
            }}
            onGoToSettings={() => {
              window.location.hash = "#/settings/focus";
            }}
          />
        )}
        {activeTab === "settings" && (
          <SettingsView
            onSignOut={handleSignOut}
            onNavigateToAuth={onNavigateToAuth}
            onGoToExams={() => setActiveTab("exams")}
          />
        )}

        </Suspense>
      </div>

      <TimerOverlays
        activeTab={activeTab}
        onNavigateFocus={() => setActiveTab("focus")}
        onSplashSkip={handleSplashSkip}
      />
    </div>
    </TaskModalsProvider>
  );
}

function AppRoot() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [isGuest, setIsGuest] = useState<boolean>(readGuestActive);

  useEffect(() => {
    if (isAuthenticated && isGuest) {
      writeGuestActive(false);
    }
  }, [isAuthenticated, isGuest]);

  useEffect(() => {
    if (!isAuthenticated && !isGuest) {
      document.title = APP_NAME;
    }
  }, [isAuthenticated, isGuest]);

  const enterGuest = useCallback(() => {
    writeGuestActive(true);
    setIsGuest(true);
  }, []);

  const exitGuest = useCallback(() => {
    writeGuestActive(false);
    setIsGuest(false);
  }, []);

  if (isLoading && !isGuest) {
    return (
      <div
        role="status"
        className="min-h-screen bg-cream flex flex-col items-center justify-center gap-4"
      >
        <BrandMark className="w-12 h-12" />
        <span className="sr-only">Loading {APP_NAME}</span>
        <div className="w-6 h-6 border-2 border-rose-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated && !isGuest) {
    return <Auth onContinueAsGuest={enterGuest} />;
  }

  return <MainApp isGuest={isGuest && !isAuthenticated} onNavigateToAuth={exitGuest} />;
}

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <AppRoot />
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
