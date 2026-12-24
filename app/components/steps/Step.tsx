"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ScriptScope } from "@/app/lib/script-generator";
import { STEPS, stepId } from "@/app/lib/steps";
import ScriptButton from "./ScriptButton";

const ActionSlot = createContext<HTMLElement | null>(null);

/**
 * The frame that every step shares. The title row ends with the main action and the
 * script button. The row under it has the status on the left and downloads on the right.
 */
export default function Step({
  index,
  action,
  script,
  status,
  downloads,
  children,
}: {
  index: number;
  action?: ReactNode;
  script?: ScriptScope;
  status?: ReactNode;
  downloads?: ReactNode;
  children: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const titleId = `${stepId(index)}-title`;

  return (
    <section
      id={stepId(index)}
      aria-labelledby={titleId}
      className="scroll-mt-14 border-t border-line py-7 first-of-type:border-t-0 lg:scroll-mt-0"
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2
          id={titleId}
          className="flex min-w-0 items-center gap-3 text-xl font-semibold tracking-tight"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm text-on-accent tabular-nums">
            {index + 1}
          </span>
          {STEPS[index].title}
        </h2>
        <div className="ml-auto flex flex-wrap justify-end gap-2 *:h-9 *:px-3.5">
          {action}
          <div ref={setSlot} className="contents *:h-9 *:px-3.5" />
          {script && <ScriptButton scope={script} />}
        </div>
      </div>
      {(status || downloads) && (
        <div className="mt-2.5 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 text-sm text-muted" aria-live="polite">
            {status}
          </div>
          <div className="ml-auto flex flex-wrap justify-end gap-2 *:h-9 *:px-3.5">
            {downloads}
          </div>
        </div>
      )}
      <div className="mt-3">
        <ActionSlot value={slot}>{children}</ActionSlot>
      </div>
    </section>
  );
}

/** Puts an action in the title row from deeper inside the step. */
export function StepAction({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot);
  return slot && createPortal(children, slot);
}
