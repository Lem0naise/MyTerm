import { clearGuestPomoSessions, guestPomoStore } from "../../data/guestPomo";
import { clearGuestTodos, guestTodoStore } from "../../data/guestTodos";
import { useStoreValue } from "../../data/guestStore";
import { useToast } from "../../data/toastContext";
import { useGuest } from "../../hooks/useGuestMode";
import { useGuestImport } from "../../data/useGuestImport";
import { useConfirm } from "../ui/confirmContext";
import { Button } from "../ui/Button";
import { Card, SectionTitle } from "../ui/Feedback";

const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: "1 – 5", action: "Switch tabs" },
  { keys: "N", action: "New task" },
  { keys: "/", action: "Search tasks (Tasks tab)" },
  { keys: "Esc", action: "Close a dialog / leave select mode" },
];

export function DataSettings() {
  const { isGuest } = useGuest();
  const guestImport = useGuestImport();
  const guestTodos = useStoreValue(guestTodoStore);
  const guestSessions = useStoreValue(guestPomoStore);
  const confirm = useConfirm();
  const { push } = useToast();

  const clearTodos = async () => {
    const ok = await confirm({
      title: "Delete guest tasks?",
      message: `Remove ${guestTodos.length} task${guestTodos.length === 1 ? "" : "s"} stored in this browser? This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    clearGuestTodos();
    push("Guest tasks deleted");
  };

  const clearSessions = async () => {
    const ok = await confirm({
      title: "Delete guest focus history?",
      message: `Remove ${guestSessions.length} saved session${guestSessions.length === 1 ? "" : "s"}? This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    clearGuestPomoSessions();
    push("Guest focus history deleted");
  };

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>This browser</SectionTitle>
        <p className="text-xs leading-relaxed text-stone-400">
          Guest data lives in this browser only. Signing in keeps a separate
          cloud copy; this section never touches your account.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="danger"
            disabled={guestTodos.length === 0}
            onClick={() => void clearTodos()}
          >
            Delete guest tasks ({guestTodos.length})
          </Button>
          <Button
            variant="danger"
            disabled={guestSessions.length === 0}
            onClick={() => void clearSessions()}
          >
            Delete guest sessions ({guestSessions.length})
          </Button>
        </div>
      </Card>

      {!isGuest && guestImport.counts.todos + guestImport.counts.sessions > 0 && (
        <Card>
          <SectionTitle>Import guest data</SectionTitle>
          <p className="text-xs leading-relaxed text-stone-400">
            Copy the guest tasks and focus sessions from this browser into your
            account. The local copy stays until you delete it.
          </p>
          <div className="mt-3">
            <Button
              variant="primary"
              disabled={
                guestImport.alreadyImported || guestImport.busy
              }
              onClick={() => void guestImport.importAll()}
            >
              {guestImport.alreadyImported
                ? "Already imported"
                : guestImport.busy
                  ? "Importing…"
                  : `Import ${guestImport.counts.todos} tasks and ${guestImport.counts.sessions} sessions`}
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <SectionTitle>Keyboard shortcuts</SectionTitle>
        <dl className="space-y-1.5">
          {SHORTCUTS.map((shortcut) => (
            <div key={shortcut.keys} className="flex items-center justify-between gap-3 text-xs">
              <dt className="font-bold text-stone-600">{shortcut.action}</dt>
              <dd className="rounded bg-cream-100 px-2 py-0.5 font-mono text-[10px] text-stone-500">
                {shortcut.keys}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
