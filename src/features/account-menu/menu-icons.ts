import type { IconComponent } from "@/components/icons/icon";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { BarChart3 } from "@/components/icons/bar-chart-3";
import { Ban } from "@/components/icons/ban";
import { BellGlyph } from "@/components/icons/bell-glyph";
import { BellOff } from "@/components/icons/bell-off";
import { BookmarkGlyph } from "@/components/icons/bookmark-glyph";
import { Bot } from "@/components/icons/bot";
import { Briefcase } from "@/components/icons/briefcase";
import { Clock } from "@/components/icons/clock";
import { Eye } from "@/components/icons/eye";
import { FileText } from "@/components/icons/file-text";
import { KeyRound } from "@/components/icons/key-round";
import { Languages } from "@/components/icons/languages";
import { Library } from "@/components/icons/library";
import { Lock } from "@/components/icons/lock";
import { Moon } from "@/components/icons/moon";
import { Palette } from "@/components/icons/palette";
import { Phone } from "@/components/icons/phone";
import { Plug } from "@/components/icons/plug";
import { Send } from "@/components/icons/send";
import { Shapes } from "@/components/icons/shapes";
import { ShieldCheck } from "@/components/icons/shield-check";
import { Trash2 } from "@/components/icons/trash-2";
import { User } from "@/components/icons/user";
import { UserCog } from "@/components/icons/user-cog";
import { Users } from "@/components/icons/users";
import { UsersRound } from "@/components/icons/users-round";
import { WandSparkles } from "@/components/icons/wand-sparkles";

/** Arama dizinindeki simge kimliği → bileşen (`lib/account-menu/search-index.ts` saf kalsın diye eşleme burada). */
export const MENU_ICONS: Record<string, IconComponent> = {
  bookmark: BookmarkGlyph,
  shapes: Shapes,
  users: Users,
  briefcase: Briefcase,
  "users-round": UsersRound,
  "bar-chart-3": BarChart3,
  "wand-sparkles": WandSparkles,
  "arrow-left-right": ArrowLeftRight,
  library: Library,
  user: User,
  bell: BellGlyph,
  "user-cog": UserCog,
  lock: Lock,
  eye: Eye,
  ban: Ban,
  moon: Moon,
  "bell-off": BellOff,
  clock: Clock,
  phone: Phone,
  palette: Palette,
  languages: Languages,
  "key-round": KeyRound,
  send: Send,
  plug: Plug,
  bot: Bot,
  "file-text": FileText,
  "shield-check": ShieldCheck,
  "trash-2": Trash2,
};
