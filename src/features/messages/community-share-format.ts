/**
 * `quote-share-format.ts` ile aynı fikir (docs/history/536-*): `messages` tablosunda topluluk için gömme sütunu yoktur (ve yeni mesaj şeması eklenmez);
 * "Kişilere gönder" topluluğu, gerçek adı + gerçek bağlantısı olan tanınabilir bir düz metin bloğu olarak `body`'ye yazar ve gösterimde karta çevrilir
 * (kapak, "Herkese açık · N üye", Katıl). Paylaşılan şey topluluğun kendisidir (`/communities/local?id=`).
 */
const COMMUNITY_ID_LINE_PATTERN = /\/communities\/local\/?\?id=([0-9a-f-]{36})\s*$/i;

/** `toUrl`: yola site kökünü ekleyen işlev (`absoluteUrl`); testte ve sunucu tarafında yol olduğu gibi kalır. */
export function composeCommunityShareBody(note: string, title: string, id: string, toUrl: (path: string) => string = (path) => path): string {
  const line = `${title}\n${toUrl(`/communities/local?id=${id}`)}`;
  return note ? `${note}\n\n${line}` : line;
}

export interface ParsedCommunityShare {
  note: string | null;
  id: string;
  /** Paylaşım bloğuna yazılan ad. */
  title: string;
}

export function parseCommunityShareBody(body: string | null | undefined): ParsedCommunityShare | null {
  if (!body) return null;
  const lines = body.split("\n");
  const urlLineIndex = lines.findIndex((line) => COMMUNITY_ID_LINE_PATTERN.test(line.trim()));
  if (urlLineIndex < 1) return null;
  const match = lines[urlLineIndex].trim().match(COMMUNITY_ID_LINE_PATTERN);
  const titleLine = lines[urlLineIndex - 1]?.trim();
  if (!match || !titleLine) return null;
  const note = lines.slice(0, urlLineIndex - 1).join("\n").trim();
  return { note: note || null, id: match[1], title: titleLine };
}
