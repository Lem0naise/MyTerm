import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import { Auth } from "./components/Auth";
import { BrandMark } from "./components/Brand";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Nav } from "./components/Nav";
import { GlobalHotkeys } from "./components/GlobalHotkeys";
import { APP_NAME } from "./lib/brand";
import { CombinedView } from "./components/home/CombinedView";
const TodayView = lazy(() =>
  import("./components/schedule/TodayView").then((module) => ({
    default: module.TodayView,
  })),
);
const TodosView = lazy(() =>
  import("./components/todos/TodosView").then((module) => ({
    default: module.TodosView,
  })),
);
const PomoView = lazy(() =>
  import("./components/pomo/PomoView").then((module) => ({
    default: module.PomoView,
  })),
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((module) => ({
    default: module.SettingsView,
  })),
);
import { FloatingPomo } from "./components/pomo/FloatingPomo";
import { SplashScreen } from "./components/pomo/SplashScreen";
import { getTimerInstance, stopTimer, persist, restoreTimer, clearTimer, subscribeToTimerChanges } from "./components/pomo/timerState";
import { startPomoForTask, type StartableTask } from "./components/pomo/startForTask";
import { initTimerLeadership, isTimerOwner } from "./components/pomo/timerLeader";
import { usePomoSessions } from "./data/usePomoSessions";
import { useTodos } from "./data/useTodos";
import { usePreferences } from "./data/preferencesStore";
import { getTodayLocal } from "./lib/date";
import { useHashTab } from "./hooks/useHashTab";
import { useTodayLocal } from "./hooks/useTodayLocal";
import { GuestContext } from "./hooks/useGuestMode";
import { ToastProvider } from "./data/toast";
import { Spinner } from "./components/ui/Feedback";
import { useToast } from "./data/toastContext";
import { ConfirmProvider } from "./components/ui/confirm";
import { TaskModalsProvider } from "./components/tasks/TaskModals";
import { GuestImportPrompt } from "./components/settings/GuestImportPrompt";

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
  const [pomoTick, setPomoTick] = useState(0);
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

  const viewer = useQuery(api.users.viewer);
  const viewerId = viewer?.id;

  const { addSession } = usePomoSessions();

  // Restore persisted timer on mount
  useEffect(() => {
    restoreTimer();
  }, []);

  // Elect a single owner tab to drive automatic completion / session saves
  useEffect(() => {
    initTimerLeadership(() => setPomoTick((t) => t + 1));
  }, []);

  // Keep in sync with timer changes made in other tabs
  useEffect(() => {
    return subscribeToTimerChanges((raw) => {
      if (raw === null) {
        clearTimer();
      } else {
        restoreTimer();
      }
      setPomoTick((t) => t + 1);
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
    // Drop cached account data so a different account can't briefly see it.
    try {
      for (const key of Object.keys(localStorage)) {
        if (
          key.startsWith("unitrack:todos:") ||
          key === "unitrack:pomo:sessions" ||
          key === "unitrack:modules" ||
          key.startsWith("unitrack:timetable:")
        ) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Storage may be unavailable.
    }
    await signOut();
  };

  const handleStartPomo = (task: StartableTask) => {
    // Don't clobber an in-progress cycle — just surface it.
    const timer = getTimerInstance();
    if (!timer?.isRunning && !timer?.isInSplash()) {
      startPomoForTask(task);
    }
    setActiveTab("focus");
    setPomoTick((t) => t + 1);
  };

  const handleSplashSkip = () => {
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
    setPomoTick((t) => t + 1);
  };

  // Pomo timer interval
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    tickRef.current = setInterval(() => {
      const timer = getTimerInstance();
      if (!timer || !timer.isRunning) return;

      // Only the owner tab performs automatic completion + session saves, so
      // two tabs sharing the same timer can't double-save.
      if (isTimerOwner() && timer.isComplete()) {
        if (timer.phase?.type === "work") {
          const d = new Date();
          const topic = timer.topic || timer.taskName || "Work";
          addSession(
            getTodayLocal(),
            d.toTimeString().split(" ")[0],
            timer.duration,
            topic,
            { taskId: timer.phase?.taskId, taskName: timer.taskName },
          );
          timer.addWorkMinutes(timer.duration);
        }
        timer.enterSplash();
        // Persist the splash so other tabs (and a reload) stay in sync
        persist();
      }

      setPomoTick((t) => t + 1);
    }, 200);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [addSession]);

  const timer = getTimerInstance();
  const showFloating = activeTab !== "focus" && timer?.isRunning;

  return (
    <TaskModalsProvider onStartPomo={handleStartPomo}>
      <GlobalHotkeys onTab={setActiveTab} />
      <GuestImportPrompt />
      <div className="h-screen flex flex-col bg-cream">
        <Nav
        activeTab={activeTab}
        onTabChange={setActiveTab}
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
            <button onClick={onNavigateToAuth} className="px-2 py-1 bg-rose-400 text-white rounded-lg text-[10px] hover:bg-rose-500">
              Sign in
            </button>
            <button onClick={() => setGuestBannerDismissed(true)} className="text-rose-300 hover:text-rose-400 text-lg leading-none">
              ×
            </button>
          </div>
        </div>
      )}

      <div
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
            onStartPomo={handleStartPomo}
          />
        )}
        {activeTab === "today" && (
          <TodayView
            onGoToTodos={() => setActiveTab("todos")}
          />
        )}
        {activeTab === "todos" && (
          <TodosView onStartPomo={handleStartPomo} />
        )}
        {activeTab === "focus" && (
          <PomoView
            pomoTick={pomoTick}
            onGoToTodos={() => setActiveTab("todos")}
            onImmersiveChange={handlePomoImmersive}
          />
        )}
        {activeTab === "settings" && (
          <SettingsView onSignOut={handleSignOut} onNavigateToAuth={onNavigateToAuth} />
        )}

        </Suspense>
        {showFloating && (
          <FloatingPomo
            timer={timer!}
            tick={pomoTick}
            onNavigate={() => setActiveTab("focus")}
          />
        )}
      </div>

      {timer?.isInSplash() && <SplashScreen onSkip={handleSplashSkip} />}
    </div>
    </TaskModalsProvider>
  );
}

function AppRoot() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [isGuest, setIsGuest] = useState(false);

  useEffect(() => {
    if (!isAuthenticated && !isGuest) {
      document.title = APP_NAME;
    }
  }, [isAuthenticated, isGuest]);

  if (isLoading) {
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
    return <Auth onContinueAsGuest={() => setIsGuest(true)} />;
  }

  return <MainApp isGuest={isGuest} onNavigateToAuth={() => setIsGuest(false)} />;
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
