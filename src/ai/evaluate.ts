import {
  BLACK,
  CANCER,
  CELL_COUNT,
  EMPTY,
  NEIGHBORS,
  WHITE,
  countBoard,
  evolveBoard,
  type Board,
  type GameResult,
  type GameState,
  type Player,
} from "../engine";

/**
 * Static evaluation weights. They are deliberately simple and readable; the
 * arena script and unit tests make it easy to tune them against one another.
 */
export const EVALUATION_WEIGHTS = {
  /** Value of one extra living cell, in centi-cells. */
  material: 100,
  /** Value of one extra legal destination on the evaluated board. */
  mobility: 3.5,
  /** Extra cost when a cancer cell touches one of the evaluated player's cells. */
  cancerContact: 2.5,
} as const;

export const TERMINAL_SCORE = 1_000_000_000;

/**
 * Terminal positions dominate every static score. From the given player's
 * point of view a win is positive, a loss negative, and a draw zero.
 */
export function scoreResult(result: GameResult, perspective: Player): number {
  if (result.winner === "draw") return 0;
  return result.winner === perspective ? TERMINAL_SCORE : -TERMINAL_SCORE;
}

export function terminalScore(state: GameState, perspective: Player): number | null {
  if (state.status !== "finished" || state.result === null) return null;
  return scoreResult(state.result, perspective);
}

/**
 * Score a settled board from one player's perspective.
 *
 * "Settled" means the board is read as it would stand after a Life update:
 * material is counted on the actual cells, mobility is counted as legal
 * destinations, and cancer exposure is penalised when a cancer cell touches the
 * evaluated player's cells. Scores are strictly zero-sum between A and B.
 */
export function evaluateSettledBoard(board: Board, perspective: Player): number {
  const ownValue = perspective === "A" ? BLACK : WHITE;
  const opponentValue = perspective === "A" ? WHITE : BLACK;

  let own = 0;
  let opponent = 0;
  let ownMobility = 0;
  let opponentMobility = 0;
  let ownCancerContacts = 0;
  let opponentCancerContacts = 0;

  for (let index = 0; index < CELL_COUNT; index += 1) {
    const value = board[index] ?? EMPTY;
    if (value === EMPTY) continue;

    const neighbors = NEIGHBORS[index] ?? [];
    let emptyNeighbors = 0;
    let cancerNeighbors = 0;
    for (let n = 0; n < neighbors.length; n += 1) {
      const neighborValue = board[neighbors[n] ?? 0] ?? EMPTY;
      if (neighborValue === EMPTY) emptyNeighbors += 1;
      else if (neighborValue === CANCER) cancerNeighbors += 1;
    }

    if (value === ownValue) {
      own += 1;
      ownMobility += emptyNeighbors;
      ownCancerContacts += cancerNeighbors;
    } else if (value === opponentValue) {
      opponent += 1;
      opponentMobility += emptyNeighbors;
      opponentCancerContacts += cancerNeighbors;
    }
  }

  const weights = EVALUATION_WEIGHTS;
  return (
    weights.material * (own - opponent) +
    weights.mobility * (ownMobility - opponentMobility) -
    weights.cancerContact * (opponentCancerContacts - ownCancerContacts)
  );
}

/**
 * Evaluate any non-terminal position from one player's point of view.
 *
 * When it is B's turn, A has already moved and the Life update is still pending.
 * Such a position is read through one "null-move" Life projection so that A's
 * one-ply agents judge material after the coming update. When it is A's turn,
 * Life has just happened (or it is the untouched opening position), so the
 * board is used directly. This keeps static scores comparable across plies.
 */
export function evaluatePosition(state: GameState, perspective: Player): number {
  const terminal = terminalScore(state, perspective);
  if (terminal !== null) return terminal;

  const board = state.turn === "B" ? evolveBoard(state.board) : state.board;
  return evaluateSettledBoard(board, perspective);
}

/** Processed counts useful for diagnostics; not used by the search itself. */
export function projectedCounts(state: GameState) {
  return countBoard(state.turn === "B" ? evolveBoard(state.board) : state.board);
}
