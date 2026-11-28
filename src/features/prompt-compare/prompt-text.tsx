import { Fragment } from "react";
import { cn } from "@/lib/utils";

const TOKEN = /(\{[^{}\n]+\})/g;

/** `{değişken}` jetonlarını vurgular (sitenin prompt değişkeni dili: küçük çip). Metin olduğu gibi (`pre-wrap`) çizilir. */
export function PromptTextWithVariables({ text, className }: { text: string; className?: string }) {
  const parts = text.split(TOKEN);
  return (
    <p className={cn("prompt-text whitespace-pre-wrap break-words text-small", className)}>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="rounded-xs bg-primary-soft px-1 text-primary-text">
            {part}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </p>
  );
}
