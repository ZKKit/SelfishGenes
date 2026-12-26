import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MESSAGES, type LanguageCode } from "./i18nMessages";
import { MAX_ROUNDS, type GameResult } from "./engine";
export type { LanguageCode } from "./i18nMessages";

export const LANGUAGES = [
  { code: "en", label: "English", htmlLang: "en" },
  { code: "zh-CN", label: "简体中文", htmlLang: "zh-CN" },
  { code: "zh-TW", label: "繁體中文", htmlLang: "zh-TW" },
  { code: "fr", label: "Français", htmlLang: "fr" },
  { code: "es", label: "Español", htmlLang: "es" },
  { code: "la", label: "Latina", htmlLang: "la" },
] as const satisfies readonly { code: LanguageCode; label: string; htmlLang: string }[];

export const LANGUAGE_STORAGE_KEY = "selfishgenes-language";

type Vars = Record<string, string | number>;
export type Translate = (key: string, vars?: Vars) => string;

export function translate(language: LanguageCode, key: string, vars: Vars = {}): string {
  const template = MESSAGES[language]?.[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    vars[name] === undefined ? whole : String(vars[name]),
  );
}

interface I18nValue {
  readonly language: LanguageCode;
  readonly setLanguage: (language: LanguageCode) => void;
  readonly t: Translate;
}

const I18nContext = createContext<I18nValue | null>(null);

function storedLanguage(): LanguageCode {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && LANGUAGES.some((language) => language.code === saved)) {
      return saved as LanguageCode;
    }
  } catch {
    // Storage can be unavailable in privacy-restricted contexts; English works.
  }
  return "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LanguageCode>(storedLanguage);
  const t = useMemo<Translate>(
    () => (key, vars) => translate(language, key, vars),
    [language],
  );

  useEffect(() => {
    const languageInfo = LANGUAGES.find((item) => item.code === language) ?? LANGUAGES[0];
    document.documentElement.lang = languageInfo.htmlLang;
    document.title = `SelfishGenes — ${translate(language, "A game of cellular survival")}`;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Persisting the language is a convenience, not a requirement to play.
    }
  }, [language]);

  const value = useMemo<I18nValue>(
    () => ({ language, setLanguage, t }),
    [language, t],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider.");
  return value;
}

/** Translate the two display labels the match engine assigns to human seats. */
export function localizeActorLabel(label: string, t: Translate): string {
  if (label === "Human") return t("Human");
  if (label === "You") return t("You");
  return label;
}

export interface LocalizedResultCopy {
  readonly eyebrow: string;
  readonly headline: string;
  readonly detail: string;
  readonly tone: "black" | "white" | "draw";
}

/** The outcome certificate and latest-event detail, in the active language. */
export function localizedResultCopy(
  result: GameResult,
  t: Translate,
): LocalizedResultCopy {
  if (result.winner === "draw") {
    if (result.reason === "extinction") {
      return {
        eyebrow: t("Mutual extinction"),
        headline: t("Both gene pools vanish."),
        detail: t(
          "The last Black and White cells perished in the same Life update. Neither player wins.",
        ),
        tone: "draw",
      };
    }
    return {
      eyebrow: t("Round limit reached"),
      headline: t("The game ends in a draw."),
      detail: t(
        "{max} rounds have been completed. Both gene pools are still alive, so neither player wins.",
        { max: MAX_ROUNDS },
      ),
      tone: "draw",
    };
  }

  const winner = t(result.winner === "A" ? "Black" : "White");
  const loser = t(result.winner === "A" ? "White" : "Black");
  const tone = result.winner === "A" ? "black" : "white";

  if (result.reason === "extinction") {
    return {
      eyebrow: t("Victory by survival"),
      headline: t("{winner} prevails.", { winner }),
      detail: t(
        "Every {loser} cell perished in the Life update. {winner} still has living cells on the board.",
        { winner, loser },
      ),
      tone,
    };
  }
  return {
    eyebrow: t("Victory by immobilisation"),
    headline: t("{winner} prevails.", { winner }),
    detail: t("{loser} had no legal move when it was time to act.", { loser }),
    tone,
  };
}

/** Render **bold** spans embedded in translated prose. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={index}>{part.slice(2, -2)}</strong>
        ) : (
          part
        ),
      )}
    </>
  );
}
