"use client";

import { useTheme } from "next-themes";
import Icon from "./icons";

/** Which icon shows is decided in CSS, because the server does not know the theme. */
export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      aria-label="Switch between light and dark"
      title="Switch between light and dark"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-line/50 hover:text-ink"
    >
      <Icon name="moon" className="size-[1.125rem] dark:hidden" />
      <Icon name="sun" className="hidden size-[1.125rem] dark:block" />
    </button>
  );
}
