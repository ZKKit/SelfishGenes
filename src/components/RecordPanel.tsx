import { Fragment, useEffect, useRef, type ChangeEvent } from "react";
import { BLACK, WHITE, squareName, type GameResult } from "../engine";
import type { HistoryEntry } from "../game/match";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  UploadIcon,
} from "./Icons";
import { PieceGlyph } from "./PieceGlyph";
import { localizeActorLabel, useI18n, type Translate } from "../i18n";

export interface RecordNotice {
  readonly tone: "success" | "error";
  readonly text: string;
}

interface RecordPanelProps {
  history: readonly HistoryEntry[];
  /** Number of moves currently shown on the board: 0 = opening position. */
  viewPly: number;
  /** 1-based ply of the last applied move, or null at the opening position. */
  activePly: number | null;
  isReplaying: boolean;
  onSeek: (ply: number) => void;
  onPlayToggle: () => void;
  onDownload: () => void;
  onImportFile: (file: File) => void;
  notice: RecordNotice | null;
  /** 1-based White move whose pre-Life board is being viewed, if any. */
  beforeLifePly: number | null;
  onViewBeforeLife: (ply: number | null) => void;
}

function colorName(player: "A" | "B", t: Translate): string {
  return player === "A" ? t("Black") : t("White");
}

function resultBadge(result: GameResult, t: Translate): string {
  const outcome =
    result.winner === "draw"
      ? t("Draw")
      : result.winner === "A"
        ? t("Black wins")
        : t("White wins");
  const reason =
    result.reason === "extinction"
      ? t("extinction")
      : result.reason === "no-legal-move"
        ? t("no legal move")
        : t("round limit");
  return `${outcome} · ${reason}`;
}

/**
 * Chronological move record with a timeline scrubber, replay controls, JSON
 * download, and JSON record import. Timeline playback only changes which saved
 * snapshot the board shows; it never mutates the live match.
 */
export function RecordPanel({
  history,
  viewPly,
  activePly,
  isReplaying,
  onSeek,
  onPlayToggle,
  onDownload,
  onImportFile,
  notice,
  beforeLifePly,
  onViewBeforeLife,
}: RecordPanelProps) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const total = history.length;
  const atStart = viewPly <= 0;
  const atEnd = viewPly >= total;

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (activePly === null) {
      list.scrollTop = 0;
      return;
    }
    const activeEntry = list.querySelector<HTMLElement>(`[data-ply="${activePly}"]`);
    if (!activeEntry) return;
    const listRect = list.getBoundingClientRect();
    const entryRect = activeEntry.getBoundingClientRect();
    if (entryRect.top < listRect.top + 6) {
      list.scrollTop -= listRect.top + 6 - entryRect.top;
    } else if (entryRect.bottom > listRect.bottom - 6) {
      list.scrollTop += entryRect.bottom - listRect.bottom + 6;
    }
  }, [activePly, history.length]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) onImportFile(file);
  }

  return (
    <section className="panel record-panel" aria-labelledby="record-title">
      <header className="panel-head">
        <div>
          <p className="eyebrow">{t("Play-by-play")}</p>
          <h2 id="record-title">{t("Move record")}</h2>
        </div>
        <div className="record-actions">
          <button
            type="button"
            className="icon-button"
            onClick={() => fileInputRef.current?.click()}
            aria-label={t("Import match record (JSON)")}
            title={t("Import match record (JSON) — replaces the current match")}
          >
            <UploadIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onDownload}
            disabled={history.length === 0}
            aria-label={t("Download match record as JSON")}
            title={t("Download match record (JSON)")}
          >
            <DownloadIcon />
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleFileChange}
        />
      </header>

      {notice ? (
        <p
          className={`record-notice record-notice--${notice.tone}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="timeline" aria-label={t("Match timeline")}>
          <div className="timeline__top">
            <div className="timeline__buttons" role="group" aria-label={t("Replay controls")}>
              <button
                type="button"
                className="timeline-btn"
                onClick={() => onSeek(0)}
                disabled={atStart}
                aria-label={t("First position")}
                title={t("First position")}
              >
                <SkipBackIcon />
              </button>
              <button
                type="button"
                className="timeline-btn"
                onClick={() => onSeek(viewPly - 1)}
                disabled={atStart}
                aria-label={t("Previous move")}
                title={t("Previous move")}
              >
                <ChevronLeftIcon />
              </button>
              <button
                type="button"
                className={`timeline-btn timeline-btn--play${isReplaying ? " is-playing" : ""}`}
                onClick={onPlayToggle}
                disabled={total === 0}
                aria-label={t(isReplaying ? "Pause replay" : "Play replay")}
                title={t(
                  isReplaying
                    ? "Pause replay"
                    : atEnd
                      ? "Replay from the start"
                      : "Play replay",
                )}
              >
                {isReplaying ? <PauseIcon /> : <PlayIcon />}
              </button>
              <button
                type="button"
                className="timeline-btn"
                onClick={() => onSeek(viewPly + 1)}
                disabled={atEnd}
                aria-label={t("Next move")}
                title={t("Next move")}
              >
                <ChevronRightIcon />
              </button>
              <button
                type="button"
                className="timeline-btn"
                onClick={() => onSeek(total)}
                disabled={atEnd}
                aria-label={t("Latest position")}
                title={t("Latest position")}
              >
                <SkipForwardIcon />
              </button>
            </div>
            <span
              className="timeline__count"
              aria-live={isReplaying ? "off" : "polite"}
              aria-atomic="true"
            >
              {t("Move {view} of {total}", { view: viewPly, total })}
            </span>
          </div>
          <input
            className="timeline__slider"
            type="range"
            min={0}
            max={total}
            step={1}
            value={viewPly}
            onChange={(event) => onSeek(Number(event.currentTarget.value))}
            disabled={total === 0}
            aria-label={t("Match timeline")}
            aria-valuetext={t("Move {view} of {total}", { view: viewPly, total })}
          />
      </div>

      <div
        className="record-list"
        ref={listRef}
        role="region"
        aria-label={t("Move record")}
        tabIndex={0}
      >
        {history.length === 0 ? (
          <div className="record-empty">
            <span className="record-empty__pieces" aria-hidden="true">
              <PieceGlyph value={BLACK} />
              <PieceGlyph value={WHITE} />
            </span>
            <p>{t("No moves yet.")}</p>
            <span>{t("Black opens. After White replies, both players acknowledge before one Life update follows.")}</span>
          </div>
        ) : (
          history.map((entry, index) => {
            const previous = history[index - 1];
            const showRound = index === 0 || previous?.round !== entry.round;
            const actorTone = entry.actorKind === "computer" ? "computer" : "human";
            const resultTone =
              entry.result?.winner === "A"
                ? "black"
                : entry.result?.winner === "B"
                  ? "white"
                  : "draw";
            const isActive = entry.ply === activePly;
            const isFuture = entry.ply > (activePly ?? 0);
            const entryClass = [
              "record-entry",
              isActive ? "record-entry--active" : "",
              isFuture ? "record-entry--future" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <Fragment key={entry.ply}>
                {showRound ? (
                  <div className={`record-round${isFuture ? " record-round--future" : ""}`}>
                    <span>{t("Round {round}", { round: String(entry.round).padStart(2, "0") })}</span>
                    <i aria-hidden="true" />
                  </div>
                ) : null}
                <div className={entryClass} data-ply={entry.ply}>
                  <div className="record-entry__head">
                    <span
                      className={`record-disc record-disc--${entry.player === "A" ? "black" : "white"}`}
                      aria-hidden="true"
                    />
                    <span className="record-entry__move">
                      <strong>{colorName(entry.player, t)}</strong>{" "}
                      <span className="record-coord">{squareName(entry.move.from)}</span>
                      <span className="record-arrow" aria-hidden="true">
                        →
                      </span>
                      <span className="record-coord">{squareName(entry.move.to)}</span>
                    </span>
                    <span className={`record-actor record-actor--${actorTone}`}>
                      {localizeActorLabel(entry.actorLabel, t)}
                    </span>
                  </div>

                  {entry.evolution ? (
                    <div className="record-life">
                      <span className="record-life__tag">{t("Life")}</span>
                      <span className="record-life__stat">{t("+{n} born", { n: entry.evolution.births })}</span>
                      <span className="record-life__stat">{t("−{n} died", { n: entry.evolution.deaths })}</span>
                      {entry.evolution.born.cancer > 0 ? (
                        <span className="record-life__stat record-life__stat--cancer">
                          {t("+{n} cancer", { n: entry.evolution.born.cancer })}
                        </span>
                      ) : null}
                      {entry.player === "B" ? (
                        <button
                          type="button"
                          className={`record-life__peek${
                            beforeLifePly === entry.ply ? " is-active" : ""
                          }`}
                          aria-pressed={beforeLifePly === entry.ply}
                          onClick={() =>
                            onViewBeforeLife(
                              beforeLifePly === entry.ply ? null : entry.ply,
                            )
                          }
                        >
                          {beforeLifePly === entry.ply
                            ? t("View after Life")
                            : t("View before Life")}
                        </button>
                      ) : null}
                    </div>
                  ) : entry.player === "B" ? (
                    <div className="record-life record-life--pending">
                      <span className="record-life__tag">{t("Life")}</span>
                      <span className="record-life__stat">{t("Awaiting acknowledgement")}</span>
                    </div>
                  ) : null}

                  {entry.result ? (
                    <div className={`record-result record-result--${resultTone}`}>
                      {resultBadge(entry.result, t)}
                    </div>
                  ) : null}
                </div>
              </Fragment>
            );
          })
        )}
      </div>
    </section>
  );
}
