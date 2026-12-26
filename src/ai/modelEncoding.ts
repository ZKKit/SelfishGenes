import {
  BLACK,
  BOARD_SIZE,
  CANCER,
  CELL_COUNT,
  EMPTY,
  MAX_ROUNDS,
  PLAYER_COLOR,
  colOf,
  getLegalMoves,
  rowOf,
  WHITE,
  type GameState,
  type Move,
} from "../engine";

/**
 * Action and input encoding shared with the Python training stack.
 * Action index = fromSquare * 8 + directionIndex, with the direction order
 * below. Squares are row-major, so fromSquare = row * 15 + column.
 */
export const MODEL_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], // 0 NW
  [-1, 0], // 1 N
  [-1, 1], // 2 NE
  [0, -1], // 3 W
  [0, 1], // 4 E
  [1, -1], // 5 SW
  [1, 0], // 6 S
  [1, 1], // 7 SE
];

export const MODEL_ACTION_COUNT = CELL_COUNT * 8;

export interface ModelAction {
  readonly action: number;
  readonly move: Move;
}

export function modelActionFromMove(move: Move): number {
  const dr = rowOf(move.to) - rowOf(move.from);
  const dc = colOf(move.to) - colOf(move.from);
  const direction = MODEL_DIRECTIONS.findIndex(
    ([rowDelta, colDelta]) => rowDelta === dr && colDelta === dc,
  );
  if (direction < 0) {
    throw new Error("A model action must be one step in one of the eight Moore directions.");
  }
  return move.from * 8 + direction;
}

/** Geometry-only inverse. Returns null for off-board destinations. */
export function modelMoveFromAction(action: number): Move | null {
  if (!Number.isInteger(action) || action < 0 || action >= MODEL_ACTION_COUNT) return null;
  const from = Math.floor(action / 8);
  const [dr, dc] = MODEL_DIRECTIONS[action % 8] ?? [0, 0];
  const row = rowOf(from) + dr;
  const col = colOf(from) + dc;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
  return { from, to: row * BOARD_SIZE + col };
}

/** Legal moves in canonical order, each paired with its model action index. */
export function legalModelActions(state: GameState): ModelAction[] {
  return getLegalMoves(state).map((move) => ({
    action: modelActionFromMove(move),
    move,
  }));
}

/**
 * Canonical policy/value input, always from the side-to-move's perspective.
 * Channels: 0 own cells, 1 opponent cells, 2 cancer cells, 3 rounds/MAX_ROUNDS.
 */
export function encodeModelInput(state: GameState): Float32Array {
  const data = new Float32Array(4 * CELL_COUNT);
  const own = PLAYER_COLOR[state.turn];
  const opponent = own === BLACK ? WHITE : BLACK;
  for (let index = 0; index < CELL_COUNT; index += 1) {
    const value = state.board[index] ?? EMPTY;
    data[index] = value === own ? 1 : 0;
    data[CELL_COUNT + index] = value === opponent ? 1 : 0;
    data[2 * CELL_COUNT + index] = value === CANCER ? 1 : 0;
  }
  data.fill(state.round / MAX_ROUNDS, 3 * CELL_COUNT, 4 * CELL_COUNT);
  return data;
}

/** Softmax over legal actions only, returned as a full 1800-entry prior vector. */
export function maskedSoftmax(
  logits: ArrayLike<number>,
  actions: readonly ModelAction[],
): Float32Array {
  const priors = new Float32Array(MODEL_ACTION_COUNT);
  if (actions.length === 0) return priors;
  let max = -Infinity;
  for (const { action } of actions) {
    const value = logits[action] ?? -Infinity;
    if (value > max) max = value;
  }
  let total = 0;
  for (const { action } of actions) {
    const weight = Math.exp((logits[action] ?? -Infinity) - max);
    priors[action] = weight;
    total += weight;
  }
  if (!Number.isFinite(total) || total <= 0) {
    const uniform = 1 / actions.length;
    for (const { action } of actions) priors[action] = uniform;
    return priors;
  }
  for (const { action } of actions) priors[action] = (priors[action] ?? 0) / total;
  return priors;
}
