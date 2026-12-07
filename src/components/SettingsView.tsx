import { useState } from "react";
import { useGuest } from "../hooks/useGuestMode";
import { AccountPanel, GuestAccountPanel } from "./AccountPanel";
import { PageHeader, PageShell } from "./ui/PageShell";
import { DataSettings } from "./settings/DataSettings";
import { FocusSettings } from "./settings/FocusSettings";
import { McpSettings } from "./settings/McpSettings";
import { ModulesSettings } from "./settings/ModulesSettings";
import { TimetableSettings } from "./settings/TimetableSettings";

type Section = "timetable" | "modules" | "focus" | "data" | "mcp" | "account";

const SECTION_LABELS: Record<Section, string> = {
  timetable: "Timetable",
  modules: "Modules",
  focus: "Focus",
  data: "Data",
  mcp: "MCP",
  account: "Account",
};

export function SettingsView({
  onSignOut,
  onNavigateToAuth,
}: {
  onSignOut: () => void;
  onNavigateToAuth: () => void;
}) {
  const { isGuest } = useGuest();
  const [section, setSection] = useState<Section>(
    isGuest ? "focus" : "timetable",
  );

  const sections: Section[] = isGuest
    ? ["focus", "data", "mcp", "account"]
    : ["timetable", "modules", "focus", "data", "mcp", "account"];

  return (
    <PageShell width="md">
      <PageHeader
        title="settings"
        subtitle={
          isGuest
            ? "Device preferences · data stays in this browser"
            : "Timetable, modules, focus and account"
        }
      />

      <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-cream-100 p-1">
        {sections.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={section === item}
            onClick={() => setSection(item)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
              section === item
                ? "bg-white text-stone-700 shadow-sm"
                : "text-stone-400 hover:text-stone-600"
            }`}
          >
            {SECTION_LABELS[item]}
          </button>
        ))}
      </div>

      {section === "timetable" && !isGuest && <TimetableSettings />}
      {section === "modules" && !isGuest && <ModulesSettings />}
      {section === "focus" && <FocusSettings />}
      {section === "data" && <DataSettings />}
      {section === "mcp" && <McpSettings />}
      {section === "account" &&
        (isGuest ? (
          <GuestAccountPanel onNavigateToAuth={onNavigateToAuth} />
        ) : (
          <AccountPanel onSignOut={onSignOut} />
        ))}
    </PageShell>
  );
}
