/** Prompt Compare — AI çağrılarının ortak yardımcıları (docs/history/490-*): JSON ayıklama, kesme, önbellek anahtarı. Saf ve bağımlılıksızdır. */

export type AiResultErrorCode = "no_json" | "invalid" | "empty";

export class AiResultError extends Error {
  code: AiResultErrorCode;
  constructor(code: AiResultErrorCode, message = "") {
    super(message || code);
    this.code = code;
  }
}

/** Modelin yanıtından JSON nesnesini çıkarır (kod çiti ve çevresindeki açıklama atılır). */
export function extractJsonObject(raw: string): unknown {
  const text = raw.replace(/```(?:json)?/gi, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AiResultError("no_json");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AiResultError("invalid", "json_parse");
  }
}

export function clipText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export function stringList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => clipText(item, maxChars))
    .filter((item) => item !== "")
    .slice(0, maxItems);
}

/** Modele giden kullanıcı metninin üst sınırı (token/maliyet koruması); kesildiyse sonuna işaret konur. */
export const MAX_PROMPT_CHARS_FOR_AI = 6000;

export function truncateForAi(text: string): string {
  return text.length > MAX_PROMPT_CHARS_FOR_AI ? `${text.slice(0, MAX_PROMPT_CHARS_FOR_AI)}\n[…truncated]` : text;
}

/** İki bağımsız 32-bit FNV-1a → 16 hanelik onaltılık özet (şifreleme değil, yalnız önbellek anahtarı). */
export function hashText(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
