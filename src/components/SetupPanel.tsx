import { PLAYABLE_AGENTS, getAgentDescriptor } from "../ai";
import { BLACK, WHITE } from "../engine";
import { MODES, type GameMode, type MatchConfig } from "../game/match";
import {
  ChevronDownIcon,
  CpuIcon,
  HumanComputerIcon,
  RestartIcon,
  UsersIcon,
} from "./Icons";
import { PieceGlyph } from "./PieceGlyph";
import { RichText, useI18n } from "../i18n";

interface ModeMeta {
  readonly label: string;
  readonly lines: readonly [string, string];
  readonly blurb: string;
  readonly Icon: typeof UsersIcon;
}

const MODE_META: Record<GameMode, ModeMeta> = {
  hvh: {
    label: "Human vs Human",
    lines: ["Human", "vs Human"],
    blurb: "Two people share this board. Black opens; White answers.",
    Icon: UsersIcon,
  },
  hvc: {
    label: "Human vs Computer",
    lines: ["Human", "vs Computer"],
    blurb: "One person against a built-in computer opponent.",
    Icon: HumanComputerIcon,
  },
  cvc: {
    label: "Computer vs Computer",
    lines: ["Computer", "vs Computer"],
    blurb: "Two computer agents play while you watch and set the pace.",
    Icon: CpuIcon,
  },
};

interface SetupPanelProps {
  draft: MatchConfig;
  onChange: (patch: Partial<MatchConfig>) => void;
  onStart: () => void;
  dirty: boolean;
}

/**
 * Draft configuration for the next match. Nothing here alters the match that
 * is currently on the board until the primary button is pressed.
 */
export function SetupPanel({ draft, onChange, onStart, dirty }: SetupPanelProps) {
  const { t } = useI18n();
  const meta = MODE_META[draft.mode];
  const computerAgent = getAgentDescriptor(draft.computerAgent);
  const blackAgent = getAgentDescriptor(draft.blackAgent);
  const whiteAgent = getAgentDescriptor(draft.whiteAgent);

  return (
    <section className="panel setup-panel" aria-labelledby="setup-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">{t("New match")}</p>
          <h2 id="setup-title">{t("Match setup")}</h2>
        </div>
        <span className="panel-number" aria-hidden="true">
          01
        </span>
      </header>

      <div className="mode-tabs" role="group" aria-label={t("Game mode for the next match")}>
        {MODES.map((mode) => {
          const item = MODE_META[mode];
          const Icon = item.Icon;
          const active = draft.mode === mode;
          return (
            <button
              key={mode}
              type="button"
              className={`mode-tab${active ? " mode-tab--active" : ""}`}
              aria-pressed={active}
              aria-label={t(item.label)}
              onClick={() => onChange({ mode })}
            >
              <Icon className="mode-tab__icon" />
              <span className="mode-tab__name" aria-hidden="true">
                <span>{t(item.lines[0])}</span>
                <span className="mode-tab__versus">{t(item.lines[1])}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mode-blurb">{t(meta.blurb)}</p>

      {draft.mode === "hvc" ? (
        <div className="setup-fields">
          <div className="field">
            <span className="field__label" id="human-side-label">
              {t("You play")}
            </span>
            <div
              className="segmented segmented--side"
              role="group"
              aria-labelledby="human-side-label"
            >
              <button
                type="button"
                className={draft.humanSide === "A" ? "is-active" : ""}
                aria-pressed={draft.humanSide === "A"}
                onClick={() => onChange({ humanSide: "A" })}
              >
                <PieceGlyph value={BLACK} className="segmented__piece" />
                <span>{t("Black")}</span>
                <small>{t("first")}</small>
              </button>
              <button
                type="button"
                className={draft.humanSide === "B" ? "is-active" : ""}
                aria-pressed={draft.humanSide === "B"}
                onClick={() => onChange({ humanSide: "B" })}
              >
                <PieceGlyph value={WHITE} className="segmented__piece" />
                <span>{t("White")}</span>
                <small>{t("second")}</small>
              </button>
            </div>
          </div>

          <label className="field">
            <span className="field__label">{t("Computer opponent")}</span>
            <span className="select-shell">
              <select
                aria-label={t("Computer opponent")}
                value={draft.computerAgent}
                onChange={(event) => onChange({ computerAgent: event.target.value })}
              >
                {PLAYABLE_AGENTS.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name} — {t(agent.tier)}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="select-shell__chevron" />
            </span>
          </label>
          {computerAgent ? (
            <p className="agent-note">
              <strong>{computerAgent.name}</strong> ·{" "}
              {t(`agent.${computerAgent.name.toLowerCase()}.blurb`)}
            </p>
          ) : null}
        </div>
      ) : null}

      {draft.mode === "cvc" ? (
        <div className="setup-fields">
          <div className="field-row">
            <label className="field">
              <span className="field__label">{t("Black · A moves first")}</span>
              <span className="select-shell">
                <select
                  aria-label={t("Black computer agent")}
                  value={draft.blackAgent}
                  onChange={(event) => onChange({ blackAgent: event.target.value })}
                >
                  {PLAYABLE_AGENTS.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} — {t(agent.tier)}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="select-shell__chevron" />
              </span>
            </label>
            <label className="field">
              <span className="field__label">{t("White · B moves second")}</span>
              <span className="select-shell">
                <select
                  aria-label={t("White computer agent")}
                  value={draft.whiteAgent}
                  onChange={(event) => onChange({ whiteAgent: event.target.value })}
                >
                  {PLAYABLE_AGENTS.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} — {t(agent.tier)}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="select-shell__chevron" />
              </span>
            </label>
          </div>
          <p className="agent-note">
            {blackAgent && whiteAgent ? (
              <RichText
                text={t(
                  "**{blackName}** · {blackTier} faces **{whiteName}** · {whiteTier}. Pause and step controls appear once the match begins; tempo can be set now or at any time.",
                  {
                    blackName: blackAgent.name,
                    blackTier: t(blackAgent.tier),
                    whiteName: whiteAgent.name,
                    whiteTier: t(whiteAgent.tier),
                  },
                )}
              />
            ) : (
              t("Choose a computer agent for each side.")
            )}
          </p>
        </div>
      ) : null}

      <button type="button" className="btn btn--brass btn--block setup-start" onClick={onStart}>
        <RestartIcon />
        <span>{t("Start new match")}</span>
      </button>
      {dirty ? (
        <p className="setup-dirty" role="status">
          <span className="setup-dirty__dot" aria-hidden="true" />
          {t("New settings apply when you start.")}
        </p>
      ) : null}
    </section>
  );
}
