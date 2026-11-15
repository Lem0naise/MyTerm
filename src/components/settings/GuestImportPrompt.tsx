import { useGuestImport } from "../../data/useGuestImport";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

export function GuestImportPrompt() {
  const { showPrompt, counts, importAll, dismiss, busy } = useGuestImport();
  if (!showPrompt) return null;

  return (
    <Modal
      onClose={dismiss}
      title="Bring your guest data?"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={dismiss} disabled={busy}>
            Not now
          </Button>
          <Button variant="primary" onClick={() => void importAll()} disabled={busy}>
            {busy ? "Importing…" : "Import into my account"}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-stone-600">
        This browser has{" "}
        <strong>
          {counts.todos} task{counts.todos === 1 ? "" : "s"}
        </strong>{" "}
        and{" "}
        <strong>
          {counts.sessions} focus session{counts.sessions === 1 ? "" : "s"}
        </strong>{" "}
        saved from guest mode. Import them into your account to keep them in the
        cloud.
      </p>
      <p className="mt-3 text-xs leading-relaxed text-stone-400">
        The local copy stays in this browser until you delete it in Settings →
        Data, so you can change your mind.
      </p>
    </Modal>
  );
}
