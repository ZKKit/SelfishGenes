import {
  BLACK,
  CANCER,
  MAX_ROUNDS,
  WHITE,
  countBoard,
  type GameState,
  type Player,
} from "../engine";
import {
  TEMPOS,
  TEMPO_DELAY_MS,
  actorFor,
  progressPercent,
  type Match,
  type Tempo,
} from "../game/match";
import { ArrowRightIcon, PauseIcon, PlayIcon, StepIcon } from "./Icons";
import { LifeAcknowledgementPanel } from "./LifeAcknowledgementPanel";
import { PieceGlyph } from "./PieceGlyph";
import { localizeActorLabel, useI18n } from "../i18n";

const TEMPO_LABEL: Record<Tempo, string> = {
  relaxed: "Relaxed",
  steady: "Steady",
  brisk: "Brisk",
  blitz: "Blitz",
};

interface LivePanelProps {
  match: Match;
  /** Snapshot currently on the board: live state, or a history-review state. */
  game: GameState;
  /** True while the board is showing an earlier saved position. */
  isReviewing: boolean;
  isThinking: boolean;
  autoRunning: boolean;
  onToggleAuto: () => void;
  onStep: () => void;
  onChangeTempo: (tempo: Tempo) => void;
  onAcknowledgeLife: (player: Player) => void;
  onViewResult: () => void;
  aiError: string | null;
}

/** Live populations, round progress, spectator controls, and match result access. */
export function LivePanel({
  match,
  game,
  isReviewing,
  isThinking,
  autoRunning,
  onToggleAuto,
  onStep,
  onChangeTempo,
  onAcknowledgeLife,
  onViewResult,
  aiError,
}: LivePanelProps) {
  const { t } = useI18n();
  const { config } = match;
  const counts = countBoard(game.board);
  const total = counts.black + counts.white + counts.cancer;
  const share = (value: number) => (total > 0 ? (value / total) * 100 : 0);
  const blackActor = localizeActorLabel(actorFor(config, "A").label, t);
  const whiteActor = localizeActorLabel(actorFor(config, "B").label, t);
  const showPlayback =
    config.mode === "cvc" && match.game.status === "playing" && !isReviewing;

  return (
    <section className="panel live-panel" aria-labelledby="live-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">{t("The field")}</p>
          <h2 id="live-title">{t("Gene pool")}</h2>
        </div>
        <span className="panel-number" aria-hidden="true">
          02
        </span>
      </header>

      <div className="pop-list">
        <div className="pop-row">
          <PieceGlyph value={BLACK} className="pop-row__piece" />
          <div className="pop-row__body">
            <div className="pop-row__head">
              <span className="pop-row__name">{t("Black cells")}</span>
              <strong className="pop-row__count">{counts.black}</strong>
            </div>
            <div className="pop-bar" aria-hidden="true">
              <span
                className="pop-bar__fill pop-bar__fill--black"
                style={{ width: `${share(counts.black)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="pop-row">
          <PieceGlyph value={WHITE} className="pop-row__piece" />
          <div className="pop-row__body">
            <div className="pop-row__head">
              <span className="pop-row__name">{t("White cells")}</span>
              <strong className="pop-row__count">{counts.white}</strong>
            </div>
            <div className="pop-bar" aria-hidden="true">
              <span
                className="pop-bar__fill pop-bar__fill--white"
                style={{ width: `${share(counts.white)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="pop-row">
          <PieceGlyph value={CANCER} className="pop-row__piece" />
          <div className="pop-row__body">
            <div className="pop-row__head">
              <span className="pop-row__name">
                {t("Cancer cells")} <em>{t("neutral")}</em>
              </span>
              <strong className="pop-row__count">{counts.cancer}</strong>
            </div>
            <div className="pop-bar" aria-hidden="true">
              <span
                className="pop-bar__fill pop-bar__fill--cancer"
                style={{ width: `${share(counts.cancer)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="round-meter">
        <div className="round-meter__head">
          <span>{t("Life ticks")}</span>
          <span>
            <strong>{game.round}</strong> / {MAX_ROUNDS}
          </span>
        </div>
        <div
          className="round-bar"
          role="progressbar"
          aria-label={t("Rounds completed")}
          aria-valuemin={0}
          aria-valuemax={MAX_ROUNDS}
          aria-valuenow={game.round}
        >
          <span style={{ width: `${progressPercent(game)}%` }} />
        </div>
      </div>

      <div className="seats" aria-label={t("Players for this match")}>
        <span className="seat">
          <i className="seat__swatch seat__swatch--black" aria-hidden="true" />
          {t("Black")} <strong>{blackActor}</strong>
        </span>
        <span className="seat">
          <i className="seat__swatch seat__swatch--white" aria-hidden="true" />
          {t("White")} <strong>{whiteActor}</strong>
        </span>
      </div>

      <LifeAcknowledgementPanel match={match} onAcknowledge={onAcknowledgeLife} />

      {aiError ? (
        <div className="inline-alert" role="alert">
          <strong>{t("Computer player error")}</strong>
          <span>{aiError}</span>
        </div>
      ) : null}

      {match.game.status === "finished" ? (
        <button type="button" className="result-reopen" onClick={onViewResult}>
          <span>
            <small>{t("Match complete")}</small>
            <strong>{t("View the result")}</strong>
          </span>
          <ArrowRightIcon />
        </button>
      ) : null}

      {showPlayback ? (
        <div className="playback">
          <div className="playback__buttons">
            <button
              type="button"
              className="btn btn--soft"
              onClick={onToggleAuto}
            >
              {autoRunning ? <PauseIcon /> : <PlayIcon />}
              <span>{autoRunning ? t("Pause") : t("Resume")}</span>
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={onStep}
              disabled={isThinking}
              title={t("Play a single computer move and stay paused")}
            >
              <StepIcon />
              <span>{t("Step")}</span>
            </button>
          </div>

        </div>
      ) : null}

      <div className="tempo">
        <span className="tempo__label" id="tempo-label">
          {t("Tempo")}
        </span>
        <div className="tempo__options" role="group" aria-labelledby="tempo-label">
          {TEMPOS.map((tempo) => (
            <button
              key={tempo}
              type="button"
              className={config.tempo === tempo ? "is-active" : ""}
              aria-pressed={config.tempo === tempo}
              title={t("{tempo} — {seconds}s between moves", {
                tempo: t(TEMPO_LABEL[tempo]),
                seconds: (TEMPO_DELAY_MS[tempo] / 1000)
                  .toFixed(2)
                  .replace(/0+$/, "")
                  .replace(/\.$/, ""),
              })}
              onClick={() => onChangeTempo(tempo)}
            >
              {t(TEMPO_LABEL[tempo])}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
