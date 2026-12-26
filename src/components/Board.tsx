import { useRef, useState, type KeyboardEvent } from "react";
import {
  BLACK,
  BOARD_SIZE,
  CANCER,
  CELL_COUNT,
  EMPTY,
  NEIGHBORS,
  PLAYER_COLOR,
  WHITE,
  colOf,
  rowOf,
  squareName,
  type GameState,
  type Move,
} from "../engine";
import { PieceGlyph } from "./PieceGlyph";
import { useI18n } from "../i18n";

const FILES = Array.from(
  { length: BOARD_SIZE },
  (_, column) => String.fromCharCode(65 + column),
);
const RANKS = Array.from({ length: BOARD_SIZE }, (_, index) => index + 1);
const REVERSED_FILES = [...FILES].reverse();
const REVERSED_RANKS = [...RANKS].reverse();
const NORMAL_CELL_ORDER = Array.from({ length: CELL_COUNT }, (_, position) => position);
const FLIPPED_CELL_ORDER = Array.from(
  { length: CELL_COUNT },
  (_, position) => CELL_COUNT - 1 - position,
);

interface BoardProps {
  game: GameState;
  selected: number | null;
  /** Empty destinations available to the selected cell. */
  targets: ReadonlySet<number>;
  /** True only when a human may act on this exact position. */
  interactive: boolean;
  /** Presentation-only 180° rotation. Logical square indices never change. */
  flipped: boolean;
  onSelect: (index: number) => void;
  onMove: (move: Move) => void;
  onClear: () => void;
}

function suggestedFocus(game: GameState): number {
  const own = PLAYER_COLOR[game.turn];
  let firstOwn = -1;
  for (let index = 0; index < CELL_COUNT; index += 1) {
    if (game.board[index] !== own) continue;
    if (firstOwn < 0) firstOwn = index;
    for (const neighbor of NEIGHBORS[index] ?? []) {
      if (game.board[neighbor] === EMPTY) return index;
    }
  }
  return firstOwn >= 0 ? firstOwn : 0;
}

/**
 * The wooden 15×15 board. Renders every square as an accessible button, with a
 * single roving tab stop and arrow-key navigation across the whole grid.
 */
export function Board({
  game,
  selected,
  targets,
  interactive,
  flipped,
  onSelect,
  onMove,
  onClear,
}: BoardProps) {
  const { t } = useI18n();
  const [focusIndex, setFocusIndex] = useState(() => suggestedFocus(game));
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const ownColor = PLAYER_COLOR[game.turn];
  const lastMove = game.lastMove;
  const files = flipped ? REVERSED_FILES : FILES;
  const ranks = flipped ? REVERSED_RANKS : RANKS;
  const cellOrder = flipped ? FLIPPED_CELL_ORDER : NORMAL_CELL_ORDER;

  function moveFocus(target: number) {
    const next = Math.max(0, Math.min(CELL_COUNT - 1, target));
    setFocusIndex(next);
    cellRefs.current[next]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") {
      if (selected !== null) {
        event.preventDefault();
        onClear();
      }
      return;
    }

    let target: number | null = null;
    const row = rowOf(index);
    const col = colOf(index);
    // On a flipped board the arrow keys follow what the player sees on screen,
    // not the logical row/column direction.
    const downStep = flipped ? -1 : 1;
    const rightStep = flipped ? -1 : 1;
    switch (event.key) {
      case "ArrowUp":
        if (row - downStep >= 0 && row - downStep < BOARD_SIZE) {
          target = index - downStep * BOARD_SIZE;
        }
        break;
      case "ArrowDown":
        if (row + downStep >= 0 && row + downStep < BOARD_SIZE) {
          target = index + downStep * BOARD_SIZE;
        }
        break;
      case "ArrowLeft":
        if (col - rightStep >= 0 && col - rightStep < BOARD_SIZE) {
          target = index - rightStep;
        }
        break;
      case "ArrowRight":
        if (col + rightStep >= 0 && col + rightStep < BOARD_SIZE) {
          target = index + rightStep;
        }
        break;
      case "Home":
        target = flipped ? index + (BOARD_SIZE - 1 - col) : index - col;
        break;
      case "End":
        target = flipped ? index - col : index + (BOARD_SIZE - 1 - col);
        break;
      default:
        break;
    }

    if (target !== null) {
      event.preventDefault();
      moveFocus(target);
    }
  }

  function handleClick(index: number) {
    if (!interactive) return;
    const value = game.board[index] ?? EMPTY;
    if (value === ownColor) {
      onSelect(index);
      return;
    }
    if (selected !== null && targets.has(index)) {
      onMove({ from: selected, to: index });
      return;
    }
    if (selected !== null) onClear();
  }

  function cellLabel(index: number): string {
    const value = game.board[index] ?? EMPTY;
    const description =
      value === BLACK
        ? t("Black cell")
        : value === WHITE
          ? t("White cell")
          : value === CANCER
            ? t("Cancer cell")
            : t("empty");
    const parts = [squareName(index), description];

    if (interactive && value === ownColor) {
      parts.push(
        selected === index
          ? t("selected. Press Enter to deselect")
          : t("selectable. Press Enter to select"),
      );
    } else if (interactive && targets.has(index)) {
      parts.push(t("legal destination. Press Enter to move here"));
    }
    if (lastMove?.from === index) parts.push(t("last move started here"));
    if (lastMove?.to === index) parts.push(t("last move ended here"));
    return parts.join(", ");
  }

  const lastFile = FILES[BOARD_SIZE - 1] ?? "O";
  const orientation = flipped
    ? t("Shown rotated 180 degrees: rows {size} to 1 from top, files {lastFile} to A from left.", {
        size: BOARD_SIZE,
        lastFile,
      })
    : t("Rows 1 to {size} from top, files A to {lastFile} from left.", {
        size: BOARD_SIZE,
        lastFile,
      });
  const boardLabel = t(
    "{size} by {size} SelfishGenes board. {orientation} Use arrow keys to move between squares in the direction shown, Enter or Space to select a cell or move, and Escape to clear a selection.",
    { size: BOARD_SIZE, orientation },
  );

  return (
    <div className="board-frame">
      <div className="board-layout">
        <span className="board-corner" aria-hidden="true" />
        <div className="board-files" aria-hidden="true">
          {files.map((file) => (
            <span key={file}>{file}</span>
          ))}
        </div>
        <span className="board-corner" aria-hidden="true" />

        <div className="board-ranks board-ranks--left" aria-hidden="true">
          {ranks.map((rank) => (
            <span key={rank}>{rank}</span>
          ))}
        </div>

        <div
          className={`board-field ${interactive ? "board-field--interactive" : "board-field--locked"}`}
          role="group"
          aria-label={boardLabel}
        >
          {cellOrder.map((index) => {
            const value = game.board[index] ?? EMPTY;
            const isOwn = interactive && value === ownColor;
            const isSelected = selected === index;
            const isTarget = interactive && selected !== null && targets.has(index);
            const classes = ["cell"];
            if (isOwn) classes.push("cell--own");
            if (isSelected) classes.push("cell--selected");
            if (isTarget) classes.push("cell--target");
            if (lastMove?.from === index) classes.push("cell--last-from");
            if (lastMove?.to === index) classes.push("cell--last-to");

            return (
              <button
                key={index}
                ref={(node) => {
                  cellRefs.current[index] = node;
                }}
                type="button"
                className={classes.join(" ")}
                tabIndex={index === focusIndex ? 0 : -1}
                aria-label={cellLabel(index)}
                aria-disabled={interactive ? undefined : true}
                onClick={() => handleClick(index)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                onFocus={() => {
                  if (focusIndex !== index) setFocusIndex(index);
                }}
              >
                {value !== EMPTY && (
                  <PieceGlyph
                    key={`${value}-${game.round}`}
                    value={value}
                    className="cell__piece"
                  />
                )}
                {isSelected && <span className="selection-ring" aria-hidden="true" />}
                {isTarget && (
                  <span className="target-marker" aria-hidden="true">
                    <span className="target-marker__dot" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="board-ranks board-ranks--right" aria-hidden="true">
          {ranks.map((rank) => (
            <span key={rank}>{rank}</span>
          ))}
        </div>

        <span className="board-corner" aria-hidden="true" />
        <div className="board-files" aria-hidden="true">
          {files.map((file) => (
            <span key={file}>{file}</span>
          ))}
        </div>
        <span className="board-corner" aria-hidden="true" />
      </div>
    </div>
  );
}
