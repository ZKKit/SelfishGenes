import { BLACK, PLAYER_COLOR, WHITE, countBoard } from "../engine";
import { actorFor, type Match } from "../game/match";
import { localizeActorLabel, localizedResultCopy, useI18n } from "../i18n";
import { RestartIcon } from "./Icons";
import { Modal } from "./Modal";
import { PieceGlyph } from "./PieceGlyph";

interface OutcomeDialogProps {
  open: boolean;
  match: Match;
  onPlayAgain: () => void;
  onReview: () => void;
}

/** End-of-match certificate, opened once automatically and available afterwards. */
export function OutcomeDialog({ open, match, onPlayAgain, onReview }: OutcomeDialogProps) {
  const { t } = useI18n();
  const result = match.game.result;
  if (!result) return null;

  const copy = localizedResultCopy(result, t);
  const counts = countBoard(match.game.board);
  const winnerColor = result.winner === "draw" ? null : PLAYER_COLOR[result.winner];
  const blackActor = localizeActorLabel(actorFor(match.config, "A").label, t);
  const whiteActor = localizeActorLabel(actorFor(match.config, "B").label, t);

  return (
    <Modal
      open={open}
      onClose={onReview}
      titleId="outcome-title"
      describedBy="outcome-detail"
      className={`modal-card--outcome outcome--${copy.tone}`}
      closeLabel={t("Close result and review the board")}
    >
      <div className="outcome">
        <div className="outcome__crest" aria-hidden="true">
          <span className="outcome__crest-ring" />
          {winnerColor !== null ? (
            <PieceGlyph value={winnerColor} className="outcome__crest-piece" />
          ) : (
            <span className="outcome__crest-pair">
              <PieceGlyph value={BLACK} />
              <PieceGlyph value={WHITE} />
            </span>
          )}
        </div>

        <p className="eyebrow eyebrow--ink">{copy.eyebrow}</p>
        <h2 id="outcome-title">{copy.headline}</h2>
        <p id="outcome-detail" className="outcome__detail">
          {copy.detail}
        </p>

        <dl className="outcome__stats" aria-label={t("Final match statistics")}>
          <div>
            <dt>{t("Rounds completed")}</dt>
            <dd>{match.game.round}</dd>
          </div>
          <div>
            <dt>{t("Black cells")}</dt>
            <dd>{counts.black}</dd>
          </div>
          <div>
            <dt>{t("White cells")}</dt>
            <dd>{counts.white}</dd>
          </div>
          <div>
            <dt>{t("Cancer cells")}</dt>
            <dd>{counts.cancer}</dd>
          </div>
        </dl>

        <p className="outcome__cast">
          {t("Black")} <strong>{blackActor}</strong>
          <span aria-hidden="true">·</span>
          {t("White")} <strong>{whiteActor}</strong>
        </p>

        <div className="outcome__actions">
          <button type="button" className="btn btn--ink" onClick={onPlayAgain}>
            <RestartIcon />
            <span>{t("Play again")}</span>
          </button>
          <button type="button" className="btn btn--paper-ghost" onClick={onReview}>
            {t("Review board")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
