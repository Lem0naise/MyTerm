import { useEffect, useRef } from "react";

// Dialogs can stack (e.g. a task sheet above a confirm dialog). Only the
// topmost one may react to Escape, and the page scroll lock is reference-counted
// so closing several dialogs at once always restores scrolling.
const dialogStack: symbol[] = [];
let scrollLocks = 0;
let previousBodyOverflow = "";

export function lockBodyScroll(): void {
  if (scrollLocks === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLocks++;
}

export function unlockBodyScroll(): void {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) document.body.style.overflow = previousBodyOverflow;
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
      event.stopPropagation();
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
