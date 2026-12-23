import { useEffect, useState } from "react";
import { useGuest } from "../hooks/useGuestMode";
import { AccountPanel, GuestAccountPanel } from "./AccountPanel";
import { Button } from "./ui/Button";
import { PageHeader, PageShell } from "./ui/PageShell";
import { DataSettings } from "./settings/DataSettings";
import { FocusSettings } from "./settings/FocusSettings";
import { McpSettings } from "./settings/McpSettings";
import { ModulesSettings } from "./settings/ModulesSettings";
import { TimetableSettings } from "./settings/TimetableSettings";

type Section = "timetable" | "modules" | "focus" | "data" | "mcp" | "account";

const ALL_SECTIONS: Section[] = [
  "timetable",
  "modules",
  "focus",
  "data",
  "mcp",
  "account",
];

const GUEST_SECTIONS: Section[] = ["focus", "data", "mcp", "account"];

const SECTION_LABELS: Record<Section, string> = {
  timetable: "Timetable",
  modules: "Modules",
  focus: "Focus",
  data: "Data",
  mcp: "MCP",
  account: "Account",
};

function readSectionFromHash(allowed: Section[], fallback: Section): Section {
  const raw = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  const [, sub] = raw.split("/");
  if (sub && allowed.includes(sub as Section)) {
    return sub as Section;
  }
  return fallback;
}

function writeSectionHash(next: Section): void {
  const nextHash = `#/settings/${next}`;
  if (window.location.hash !== nextHash) {
    window.location.hash = nextHash;
  }
}

export function SettingsView({
  onSignOut,
  onNavigateToAuth,
  onGoToExams,
}: {
  onSignOut: () => void;
  onNavigateToAuth: () => void;
  onGoToExams?: () => void;
}) {
  const { isGuest } = useGuest();
  const sections = isGuest ? GUEST_SECTIONS : ALL_SECTIONS;
  const fallback: Section = isGuest ? "focus" : "timetable";

  const [section, setSection] = useState<Section>(() =>
    readSectionFromHash(sections, fallback),
  );

  useEffect(() => {
    const onHashChange = () => {
      setSection(readSectionFromHash(sections, fallback));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [sections, fallback]);

  const activeSection = sections.includes(section) ? section : fallback;

  const selectSection = (next: Section) => {
    setSection(next);
    writeSectionHash(next);
  };

  return (
    <PageShell width="md">
      <PageHeader
        title="settings"
        subtitle={
          isGuest
            ? "Device preferences · data stays in this browser"
            : "Timetable, modules, focus and account"
        }
        actions={
          onGoToExams ? (
            <Button variant="secondary" size="sm" onClick={onGoToExams}>
              Exams →
            </Button>
          ) : undefined
        }
      />

      <div
        role="tablist"
        aria-label="Settings sections"
        className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-cream-100 p-1 sm:flex"
      >
        {sections.map((item) => {
          const selected = activeSection === item;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectSection(item)}
              className={`rounded-lg px-2 py-1.5 text-xs font-bold transition-colors sm:flex-1 ${
                selected
                  ? "bg-white text-stone-700 shadow-sm"
                  : "text-stone-400 hover:text-stone-600"
              }`}
            >
              {SECTION_LABELS[item]}
            </button>
          );
        })}
      </div>

      {activeSection === "timetable" && !isGuest && <TimetableSettings />}
      {activeSection === "modules" && !isGuest && (
        <ModulesSettings onGoToExams={onGoToExams} />
      )}
      {activeSection === "focus" && <FocusSettings />}
      {activeSection === "data" && <DataSettings />}
      {activeSection === "mcp" && <McpSettings />}
      {activeSection === "account" &&
        (isGuest ? (
          <GuestAccountPanel onNavigateToAuth={onNavigateToAuth} />
        ) : (
          <AccountPanel onSignOut={onSignOut} />
        ))}
    </PageShell>
  );
}
