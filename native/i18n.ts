// Localization: the browser build's tables (keyed strings in the nine StarHermit
// locales) in assets/strings.json, on the engine's strings: the interface language
// the runtime reports (the player's choice in Options › Language, else the
// account's preferred language or the device's), its locale chain, and the
// account lines the engine keeps (`starhermit.*`). Every string is drawn through
// T() each frame, so a change shows on the next frame and never restarts the round.
import {files, preferences, strings} from "starhermit:engine";

// Locale tables are split per language. Only the player's fallback chain is
// parsed and kept (en-US first, so it remains the default). Other locales stay
// in the package until the language changes.
const __stringLocales = new Set<string>();
let __stringsBusy = false;
let __stringsWatching = false;
function loadGameStrings(dir: string): void {
  if (__stringsBusy) return;
  __stringsBusy = true;
  try {
    let tag = "en";
    try {
      const language = preferences().language;
      if (language) tag = language;
    } catch { /* preferences are not ready while the module is still loading */ }
    const want = stringLocalesFor(tag);
    const ordered = [...want.filter((locale) => locale === "en-US"), ...want.filter((locale) => locale !== "en-US")];
    const batch: { [locale: string]: unknown } = {};
    for (const locale of ordered) {
      if (__stringLocales.has(locale)) continue;
      const path = `${dir}/${locale}.json`;
      if (!files.exists(path)) continue;
      const table = files.readJson(path);
      if (!table || typeof table !== "object" || Array.isArray(table)) continue;
      batch[locale] = table;
    }
    const added = Object.keys(batch);
    if (added.length) {
      strings.load(batch);
      for (const locale of added) __stringLocales.add(locale);
    }
  } finally {
    __stringsBusy = false;
  }
  if (!__stringsWatching) {
    __stringsWatching = true;
    strings.onChange(() => loadGameStrings(dir));
  }
}
function stringLocalesFor(tag: string): string[] {
  const out: string[] = [];
  const add = (locale: string): void => { if (locale && !out.includes(locale)) out.push(locale); };
  const bits = tag.replace(/_/g, "-").split("-").filter(Boolean);
  const language = (bits[0] || "en").toLowerCase();
  const regionBit = bits.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part));
  const region = regionBit ? (/^\d{3}$/.test(regionBit) ? regionBit : regionBit.toUpperCase()) : "";
  add(region ? `${language}-${region}` : language);
  if (bits.length > 2) {
    add(bits.map((part, index) => index === 0 ? language : (/^[A-Za-z]{2}$/.test(part) ? part.toUpperCase() : part)).join("-"));
  }
  if (language === "en" && region && region !== "US" && region !== "CA") add("en-001");
  if (language === "en" && region && region !== "US") add("en-GB");
  if (language === "es" && region !== "ES") add("es-419");
  if (language === "es") add("es-ES");
  if (language === "fr") add("fr-FR");
  if (language === "fr" && region === "CA") add("fr-CA");
  if (language === "de") add("de-DE");
  if (language === "pt" && region !== "BR") add("pt-PT");
  if (language === "pt") add("pt-BR");
  if (language === "it") add("it-IT");
  if (language === "nl") add("nl-NL");
  if (language === "ja") add("ja-JP");
  if (language === "zh") {
    const traditional = region === "HK" || region === "TW" || region === "MO";
    add(traditional ? "zh-HK" : "zh-CN");
    if (!traditional) add("zh-SG");
  }
  if (language === "yue") add("yue-HK");
  if (language === "ru") add("ru-FI");
  add(language);
  add("en-US");
  return out;
}
import * as ui from "starhermit:ui";

loadGameStrings("assets/l10n/strings");
strings.defaultLocale = "en-US";
ui.setLanguage(strings.locale);
strings.onChange((locale) => ui.setLanguage(locale));

export type Vars = Record<string, string | number>;
/** i18n.js t(): the key's string with {name} placeholders from vars. */
export function T(key: string, vars?: Vars | null): string { return strings.t(key, vars ?? undefined); }
/** The engine's account strings (signIn, invite, inviteCopied, inviteLink, signedOut, leaderboardPosting, leaderboardRank, leaderboardPosted, leaderboardNotPosted). */
export function S(key: string, vars?: Vars): string { return strings.t(`starhermit.${key}`, vars); }
/** Rule-card markup ("<strong>Goal.</strong> Route…") as plain text: { head, body }. */
export function rich(key: string, vars?: Vars): { head: string; body: string } {
  const s = T(key, vars).replace(/<kbd>(.*?)<\/kbd>/g, "$1");
  const m = /^<strong>(.*?)<\/strong>\s*(.*)$/s.exec(s);
  const strip = (x: string): string => x.replace(/<[^>]+>/g, "");
  return m ? { head: strip(m[1]!), body: strip(m[2]!) } : { head: "", body: strip(s) };
}
const PACK_NAME_KEYS: Record<string, string> = {
  kids: "namePackKids", starter: "namePackStarter", regular: "namePackRegular",
  jumbo: "namePackJumbo", extreme: "namePackExtreme", cover: "namePackCover",
  bridges: "namePackBridges", warps: "namePackWarps", timed: "namePackTimed",
};
export function packName(packId: string): string {
  return PACK_NAME_KEYS[packId] ? T(PACK_NAME_KEYS[packId]!) : packId;
}
/** i18n.js levelName: the display name of a level id. */
export function levelName(id: string): string {
  let m: RegExpExecArray | null;
  if (id === "tutorial") return T("lvlTutorial");
  if ((m = /^stage-(\d+)$/.exec(id))) return T("lvlStage", { n: m[1]! });
  if ((m = /^practice-(easy|medium|hard)$/.exec(id))) return T("lvlPractice", { level: T("diff" + m[1]![0]!.toUpperCase() + m[1]!.slice(1)) });
  if ((m = /^challenge-(\d+)$/.exec(id))) return T("lvlChallenge", { n: m[1]! });
  if ((m = /^cover-(\d+)$/.exec(id))) return T("lvlCover", { n: m[1]! });
  if ((m = /^pack-([a-z]+)-(\d+)$/.exec(id))) return T("lvlPack", { pack: packName(m[1]!), n: m[2]! });
  if ((m = /^daily-(\d{4}-\d{2}-\d{2})(?:-([23]))?$/.exec(id))) {
    const day = T("lvlDaily", { date: m[1]! });
    const board = T("dailyBoard", { n: m[2] ?? "1" });
    return `${day} · ${board}`;
  }
  return id;
}
