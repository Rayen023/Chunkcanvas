import type { ReactNode } from "react";

/** A list on the left, and what is picked in it on the right. */
export default function Preview({
  list,
  title,
  tools,
  children,
}: {
  list: ReactNode;
  title: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line sm:flex sm:h-[48dvh] sm:min-h-80">
      <div
        data-preview-list
        className="relative max-h-44 overflow-y-auto border-b border-line bg-surface p-1.5 sm:max-h-none sm:w-80 sm:shrink-0 sm:border-r sm:border-b-0"
      >
        {list}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-11 items-center gap-3 border-b border-line px-4 text-sm">
          <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
          {tools}
        </div>
        {children}
      </div>
    </div>
  );
}

export function PreviewItem({
  isCurrent,
  title,
  onClick,
  children,
}: {
  isCurrent: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={isCurrent}
      title={title}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-line/50 aria-[current=true]:bg-accent-soft aria-[current=true]:font-medium aria-[current=true]:text-accent-text"
    >
      {children}
    </button>
  );
}

export const PREVIEW_TEXT =
  "block h-[36dvh] w-full resize-none bg-page px-4 py-3 text-sm leading-relaxed -outline-offset-2 sm:h-auto sm:flex-1";
