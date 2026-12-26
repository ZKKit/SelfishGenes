import { describe, expect, it } from "vitest";
import { LANGUAGES, translate } from "./i18n";
import { MESSAGES } from "./i18nMessages";

describe("interface languages", () => {
  it("offers all six requested languages, including Latin", () => {
    expect(LANGUAGES.map((language) => language.label)).toEqual([
      "English",
      "简体中文",
      "繁體中文",
      "Français",
      "Español",
      "Latina",
    ]);
  });

  it("keeps a complete, matching key set in every translated locale", () => {
    const reference = Object.keys(MESSAGES["zh-CN"]).sort();
    expect(reference.length).toBeGreaterThan(200);
    for (const { code } of LANGUAGES) {
      if (code === "en") continue;
      expect(Object.keys(MESSAGES[code]).sort()).toEqual(reference);
    }
  });

  it("interpolates placeholders in every language", () => {
    for (const { code } of LANGUAGES) {
      const rendered = translate(code, "{color} wins", { color: "X" });
      expect(rendered).toContain("X");
      expect(rendered).not.toContain("{color}");
    }
    expect(translate("la", "{winner} prevails.", { winner: "Nigri" })).toBe(
      "Nigri vincunt.",
    );
    expect(translate("zh-TW", "Life update")).toBe("生命更新");
  });
});
