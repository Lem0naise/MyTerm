import { useState, useEffect, useRef } from "react";
import { getTimerInstance } from "./timerState";
import { isTimerOwner } from "./timerLeader";
import { playChime } from "./sound";

function computeRemainingSeconds(splashUntil: Date | null | undefined): number {
  if (!splashUntil) return 0;
  return Math.max(0, Math.ceil((splashUntil.getTime() - Date.now()) / 1000));
}

export function SplashScreen({ onSkip }: { onSkip: () => void }) {
  const timer = getTimerInstance();
  const [countdown, setCountdown] = useState(() =>
    computeRemainingSeconds(timer?.splashUntil),
  );
  const soundPlayed = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    containerRef.current?.focus();

    let stopChime: (() => void) | null = null;
    if (!soundPlayed.current) {
      soundPlayed.current = true;
      // Only the owner drives the splash, so only it makes the noise.
      if (isTimerOwner()) {
        const isBreak = timer?.splashLabel === "BREAK TIME";
        stopChime = playChime({ descending: !isBreak, repeats: 5 });
      }
    }

    const syncCountdown = () => {
      const current = getTimerInstance();
      const left = computeRemainingSeconds(current?.splashUntil);
      setCountdown(left);
      // Only the owner auto-exits the splash to avoid concurrent localStorage
      // overwrites across tabs; manual clicks still work from any tab.
      if (left <= 0 && isTimerOwner() && current?.isInSplash()) {
        onSkipRef.current();
      }
    };

    const id = window.setInterval(syncCountdown, 250);
    document.addEventListener("visibilitychange", syncCountdown);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", syncCountdown);
      stopChime?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!timer?.isInSplash()) return null;

  const isBreak = timer.splashLabel === "BREAK TIME";
  const bgFrom = isBreak ? "#98d9c2" : "#f4a7b9";
  const bgTo = isBreak ? "#50b894" : "#e7768f";
  const textColor = isBreak ? "text-mint-600" : "text-rose-600";
  const heading = isBreak ? "Take a Break!" : "Get to Work!";

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      tabIndex={-1}
      onClick={onSkip}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSkip();
        }
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center cursor-pointer overflow-hidden focus:outline-none"
      style={{ background: `linear-gradient(135deg, ${bgFrom} 0%, ${bgTo} 100%)` }}
    >
      {/* Paint splash blobs */}
      <div className="absolute inset-0 opacity-30 pointer-events-none">
        <div
          className="absolute rounded-full motion-safe:animate-ping"
          style={{
            width: 300, height: 300,
            background: `radial-gradient(circle, rgba(255,255,255,0.6) 0%, transparent 70%)`,
            top: "10%", left: "5%",
            animationDuration: "3s",
          }}
        />
        <div
          className="absolute rounded-full motion-safe:animate-pulse"
          style={{
            width: 200, height: 200,
            background: `radial-gradient(circle, rgba(255,255,255,0.4) 0%, transparent 70%)`,
            top: "50%", right: "10%",
            animationDuration: "2s",
          }}
        />
        <div
          className="absolute rounded-full motion-safe:animate-bounce"
          style={{
            width: 250, height: 250,
            background: `radial-gradient(circle, rgba(255,255,255,0.3) 0%, transparent 70%)`,
            bottom: "5%", left: "30%",
            animationDuration: "4s",
          }}
        />
        <div
          className="absolute rounded-full"
          style={{
            width: 150, height: 150,
            background: `radial-gradient(circle, rgba(255,255,255,0.5) 0%, transparent 70%)`,
            top: "20%", right: "25%",
            animation: "splashPulse 2s ease-in-out infinite",
          }}
        />
      </div>

      {/* Splatter dots */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              width: 8 + (i * 3) % 20,
              height: 8 + (i * 3) % 20,
              top: `${Math.abs(Math.sin(i * 1.7)) * 90}%`,
              left: `${Math.abs(Math.cos(i * 2.3)) * 90}%`,
              animationDelay: `${i * 0.15}s`,
              animation: "splashDot 1.5s ease-out infinite",
            }}
          />
        ))}
      </div>

      {/* Content */}
      <div className="relative z-10 text-center select-none px-4 max-w-full">
        <p className="text-[10px] font-bold text-white/80 uppercase tracking-[0.3em] mb-3">
          {isBreak ? "Work done!" : "Break done!"}
        </p>
        <h1 className={`text-[clamp(1.5rem,11vw,4.5rem)] font-bold font-hand ${textColor} drop-shadow-lg`}
          style={{ textShadow: "0 4px 20px rgba(0,0,0,0.15)" }}
        >
          {heading}
        </h1>
        <div className="mt-8 text-[clamp(1.5rem,9vw,3rem)] font-bold font-pomo text-white drop-shadow-lg">
          {countdown}
        </div>
        <p className="mt-6 text-xs font-bold text-white/60 uppercase tracking-wider">
          tap or press space to skip
        </p>
      </div>

      <style>{`
        @keyframes splashPulse {
          0%, 100% { transform: scale(1); opacity: 0.5; }
          50% { transform: scale(1.4); opacity: 0.2; }
        }
        @keyframes splashDot {
          0% { transform: scale(0); opacity: 1; }
          100% { transform: scale(3); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
