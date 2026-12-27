import { useEffect, useRef, type RefObject } from "react";

/**
 * Keeps a keyboard user's place. When something they had in focus goes away, because the step
 * changed or a button was switched off while sending, the focus goes to the heading of what is
 * there now. It is never taken from a control that has it, nor on arrival.
 */
export function useKeepFocus<T extends HTMLElement>(step: unknown, busy = false): RefObject<T> {
  const ref = useRef<T>(null);
  const seen = useRef<{ step: unknown; busy: boolean }>();
  useEffect(() => {
    const before = seen.current;
    seen.current = { step, busy };
    if (!before || (before.step === step && before.busy === busy)) return;
    const held = document.activeElement;
    if (!ref.current || (held && held !== document.body && !held.matches(":disabled"))) return;
    const place = ref.current.querySelector<HTMLElement>("h2, h3") ?? ref.current;
    place.tabIndex = -1;
    place.focus({ preventScroll: before.step === step });
  }, [step, busy]);
  return ref;
}
