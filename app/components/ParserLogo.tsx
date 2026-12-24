import Image from "next/image";
import { isCustom } from "@/app/lib/files";
import type { CustomId, ParserId } from "@/app/lib/types";

type Logo = { src: string; isBlack?: boolean } | { letter: string; color: string };

const LOGOS: Record<Exclude<ParserId, CustomId>, Logo> = {
  builtin: { src: "/icon.svg" },
  openrouter: { src: "/tech-icons/openrouter.svg", isBlack: true },
  gemini: { letter: "G", color: "bg-blue-700" },
  openai: { letter: "O", color: "bg-neutral-700" },
  anthropic: { letter: "A", color: "bg-orange-800" },
  mistral: { letter: "M", color: "bg-red-800" },
  huggingface: { letter: "H", color: "bg-amber-700" },
  fireworks: { letter: "F", color: "bg-violet-700" },
  ollama: { src: "/tech-icons/ollama.svg", isBlack: true },
  docling: { src: "/tech-icons/docling.svg" },
  vllm: { src: "/tech-icons/vllm-color.svg" },
};

export default function ParserLogo({ parser }: { parser: ParserId }) {
  const logo: Logo = isCustom(parser)
    ? { letter: "C", color: "bg-teal-800" }
    : LOGOS[parser];
  if ("letter" in logo) {
    return (
      <span
        aria-hidden
        className={`flex size-4 items-center justify-center rounded text-[0.625rem] font-bold text-white ${logo.color}`}
      >
        {logo.letter}
      </span>
    );
  }
  const { src, isBlack } = logo;
  return (
    <Image
      src={src}
      alt=""
      width={16}
      height={16}
      unoptimized
      className={`size-4 ${isBlack ? "dark:invert" : ""}`}
    />
  );
}
