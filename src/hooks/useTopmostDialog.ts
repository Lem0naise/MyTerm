import { useEffect, useRef, type RefObject } from "react";

// Dialogs can stack (e.g. a task sheet above a confirm dialog). Only the
// topmost one may react to Escape, and the page scroll lock is reference-counted
// so closing several dialogs at once always restores scrolling.
const dialogStack: symbol[] = [];
let scrollLocks = 0;
let previousBodyOverflow = "";
let previousContainerOverflow = "";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getScrollContainer(): HTMLElement | null {
  return typeof document !== "undefined"
    ? document.getElementById("app-scroll-container")
    : null;
}

export function lockBodyScroll(): void {
  if (scrollLocks === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const container = getScrollContainer();
    if (container) {
      previousContainerOverflow = container.style.overflow;
      container.style.overflow = "hidden";
    }
  }
  scrollLocks++;
}

export function unlockBodyScroll(): void {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) {
    document.body.style.overflow = previousBodyOverflow;
    const container = getScrollContainer();
    if (container) {
      container.style.overflow = previousContainerOverflow;
    }
  }
}

/**
 * Traps Tab/Shift+Tab inside `panelRef` while mounted and restores focus to the
 * element that triggered the dialog when it closes.
 */
export function useDialogFocusTrap(panelRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    lockBodyScroll();
    panelRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || document.activeElement === panel) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unlockBodyScroll();
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [panelRef]);
}

/** Close on Escape, but only while this dialog is the topmost one. */
export function useTopmostDialog(onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const token = Symbol("dialog");
    dialogStack.push(token);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (dialogStack[dialogStack.length - 1] !== token) return;
      event.stopImmediatePropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      const index = dialogStack.indexOf(token);
      if (index !== -1) dialogStack.splice(index, 1);
    };
  }, []);
}
