/**
 * Bu oturumda SİLİNEN içeriklerin kimlikleri. Silme başarılı olunca `PostMenu` buraya yazar; Geri tuşuyla belleğinden dönen
 * ya da cihazdaki son kopyadan çizilen akış listeleri (`useFeedPages`, `useForYouPages`) silinmiş gönderiyi tekrar göstermesin.
 * Yalnız bellektedir (sayfa yenilenince gerçek liste zaten sunucudan gelir).
 */
const deletedIds = new Set<string>();

export function markContentDeleted(id: string): void {
  deletedIds.add(id);
}

/** Silinmiş gönderileri listeden çıkarır; hiçbiri silinmediyse aynı diziyi döndürür. */
export function withoutDeleted<T extends { data: { id: string } }>(items: T[]): T[] {
  if (deletedIds.size === 0) return items;
  const kept = items.filter((item) => !deletedIds.has(item.data.id));
  return kept.length === items.length ? items : kept;
}
