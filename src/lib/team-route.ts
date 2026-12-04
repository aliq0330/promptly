/**
 * Ekip proje adresinin TEK çözümleyicisi (docs/history/522-*). Statik export yüzünden her ekran `/teams/local?id=&tab=projects&…` altındadır;
 * hangi ekranın açılacağını `view` parametresi söyler:
 *   project (proje ana ekranı) · file (dosya: liste) · board (pano tuvali) · area (eski proje geneli alan / pano sayfası) · review (lider onay kuyruğu).
 * Eski adresler (bildirimler, SQL'in yazdığı bağlantılar, kayıtlı yer imleri) `view`'suz gelir: `sub=board`, `review=1`, `file=`, `board=` aynen okunur
 * ve aynı ekrana çözülür — bu yüzden bu dosya eski kuralı SİLMEZ. Bileşenler `params.get("sub")` gibi okumalar YAZMAZ, `resolveTeamRoute` kullanır.
 */

export type TeamView = "project" | "file" | "area" | "board" | "review";
export const TEAM_VIEWS: readonly TeamView[] = ["project", "file", "area", "board", "review"];

export function isTeamView(value: unknown): value is TeamView {
  return typeof value === "string" && (TEAM_VIEWS as readonly string[]).includes(value);
}

export interface TeamRoute {
  /** Hiçbir proje seçili değilse `null` (ekip genel bakışı). */
  view: TeamView | null;
  project: string | null;
  file: string | null;
  board: string | null;
  item: string | null;
  focus: string | null;
  comment: string | null;
  /** Dosya listesinde etkin grup süzgeci (eski `?group=` klasör adresi de buna çözülür). */
  group: string | null;
  add: boolean;
}

type Getter = (key: string) => string | null | undefined;

const clean = (value: string | null | undefined) => (value ? value : null);

/**
 * Adres parametrelerinden ekranı çözer. Açık `view` kazanır; yoksa eski kural (`review` › `sub=board` › `file` › `board` › proje).
 * Pano tuvali açıkken `item` varsa ekran liste (çekmece) olur: öğe ayrıntısı listenin üstünde açılır (eski davranış).
 */
export function resolveTeamRoute(get: Getter): TeamRoute {
  const project = clean(get("project"));
  const file = clean(get("file"));
  const board = clean(get("board"));
  const item = clean(get("item"));
  const rawView = get("view");
  const base = { project, file, board, item, focus: clean(get("focus")), comment: clean(get("comment")), group: clean(get("group")), add: get("add") === "1" };
  if (!project) return { ...base, view: null };

  let view: TeamView;
  if (isTeamView(rawView)) view = rawView;
  else if (get("review")) view = "review";
  else if (get("sub") === "board") view = "board";
  else if (file) view = "file";
  else if (board) view = "area";
  else view = "project";

  // Pano tuvali + öğe çekmecesi = liste ekranı; hangisinin listesi olduğunu adresteki kimlik söyler.
  if (view === "board" && item) view = file ? "file" : board ? "area" : "project";
  // Kimliği olmayan ekran proje ana ekranına düşer (bozuk/kısaltılmış adres).
  if (view === "file" && !file) view = board ? "area" : "project";
  if (view === "area" && !board) view = file ? "file" : "project";
  return { ...base, view };
}

export interface TeamRouteInput {
  view?: TeamView | null;
  file?: string | null;
  board?: string | null;
  item?: string | null;
  focus?: string | null;
  comment?: string | null;
  group?: string | null;
  add?: boolean;
}

/** `resolveTeamRoute`un tersi: istenen ekran için adres parametreleri (yalnız dolu olanlar). `view` her zaman yazılır. */
export function teamRouteParams(project: string | null | undefined, input: TeamRouteInput = {}): Record<string, string | null> {
  const view: TeamView | null = project
    ? (input.view ?? (input.board && !input.file ? "area" : input.file ? "file" : "project"))
    : null;
  return {
    project: project ?? null,
    view,
    file: input.file ?? null,
    board: input.board ?? null,
    item: input.item ?? null,
    focus: input.focus ?? null,
    comment: input.comment ?? null,
    group: input.group ?? null,
    add: input.add ? "1" : null,
  };
}
