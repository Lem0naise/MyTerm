import { SessionWrapUpCard } from "./SessionWrapUpCard";
import { lastCompletedInfo } from "./timerState";

/* ── Complete View ── */
export function CompleteView({
  onRestart,
  onMenu,
}: {
  onRestart: () => void;
  onMenu: () => void;
}) {
  const { mins, topic } = lastCompletedInfo;

  return (
    <div className="text-center space-y-6 py-8">
      <div className="text-6xl mb-2">
        <svg className="w-20 h-20 mx-auto text-mint-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <h3 className="text-2xl font-bold font-hand text-4xl text-stone-600">
        cycle complete!
      </h3>
      <p className="text-stone-500">
        {mins} minutes of work{topic ? ` on ${topic}` : ""}
      </p>

      <div className="mx-auto max-w-md">
        <SessionWrapUpCard />
      </div>

      <div className="flex gap-3 justify-center pt-2">
        <button
          onClick={onRestart}
          className="px-6 py-2.5 bg-rose-400 hover:bg-rose-500 text-white font-bold rounded-xl text-sm transition-colors shadow-sm"
        >
          Start Another
        </button>
        <button
          onClick={onMenu}
          className="px-6 py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors"
        >
          Menu
        </button>
      </div>
    </div>
  );
}

