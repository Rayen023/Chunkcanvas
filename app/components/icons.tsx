const PATHS = {
  upload: "M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5",
  download: "M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3M12 4v12m0 0l-4.5-4.5M12 16l4.5-4.5",
  folder: "M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z",
  close: "M6 6l12 12M18 6L6 18",
  trash: "M4 7h16M10 11v6m4-6v6M9 7V4h6v3M6 7l1 13h10l1-13",
  chevron: "M6 9l6 6 6-6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  play: "M7 5l12 7-12 7V5z",
  plus: "M12 5v14M5 12h14",
  menu: "M4 7h16M4 12h16M4 17h16",
  sidebar: "M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM9 4v16",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14",
  text: "M5 6h14M5 10h14M5 14h14M5 18h8",
  document: "M6 3h8l5 5v13H6V3zM14 3v5h5M9 13h7M9 17h5",
  slides: "M3 5h18v11H3V5zM12 16v4M8 20h8",
  globe:
    "M21 12a9 9 0 11-18 0 9 9 0 0118 0zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z",
  book: "M12 6.5C10 5 7 4.5 3 4.5V18c4 0 7 .5 9 2 2-1.5 5-2 9-2V4.5c-4 0-7 .5-9 2zM12 6.5V20",
  table: "M4 5h16v14H4V5zM4 10h16M4 14.5h16M10 10v9",
  image: "M4 5h16v14H4V5zM4 16l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5v.01",
  audio: "M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3",
  video: "M3 6h12v12H3V6zM15 10.5l6-3.5v10l-6-3.5",
  search: "M20 20l-4.5-4.5M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z",
  refresh: "M20 5v5h-5M4 19v-5h5M19.5 10A8 8 0 006 6.3L4 8m16 8l-2 1.7A8 8 0 014.5 14",
  settings:
    "M4 7h9m4 0h3M4 17h3m4 0h9M15 9.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM9 19.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  sun: "M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6L7 7m10 10l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M16 12a4 4 0 11-8 0 4 4 0 018 0z",
  moon: "M20 14.5A8.5 8.5 0 119.5 4a7 7 0 0010.5 10.5z",
  alert: "M12 8v5m0 3v.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
};

export type IconName = keyof typeof PATHS;

export default function Icon({
  name,
  className = "size-4",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      className={`shrink-0 ${className}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
