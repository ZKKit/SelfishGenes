# SelfishGenes rules as implemented

This is the precise rule specification for version 0.1. It records the
edge-case choices confirmed for this implementation. The canonical executable
definition is the pure TypeScript engine in [`src/engine`](../src/engine), and
the unit tests in [`src/engine/engine.test.ts`](../src/engine/engine.test.ts)
cover every ruling below.

## 1. Board and starting position

- The board is 15 × 15. Rows are numbered 1–15 from top to bottom; columns are
  A–O from left to right. Internally a square is an index
  `row * 15 + column`, both zero-based, so A1 is index 0 and O15 is index 224.
- **Black (Player A)** moves first. It starts with 16 cells in rows 1–3: in
  each three-column block (A–C, E–G, I–K, M–O) the left-middle, top-middle,
  bottom-middle and right-middle cells form a plus without its centre.
- **White (Player B)** moves second. It starts with 20 cells in rows 13–15:
  in each of those blocks the four corners and the centre form an X.
- Files D, H and L remain empty in the starting formation.
- There are no cancer cells in the opening position.
- **No Life update is performed at setup.** The first update happens after
  Black and White have each made their first move.
- The game is bounded. Squares outside the 15 × 15 board do not exist, are not
  neighbours, and cannot be moved to. Nothing wraps around an edge.
- The interface can display the board rotated 180° with **Flip board**. This is
  presentation only: square names such as A1 always refer to the same logical
  squares, move legality and history are unchanged, and all rules below are
  written in the logical coordinate system.

## 2. A turn

On a turn the player to move must move **exactly one** cell they own:

- the source square must contain one of that player's cells;
- the destination must be one of the source's **eight neighbouring squares**,
  orthogonal or diagonal (Moore adjacency);
- the destination must be inside the board and **empty**;
- the source becomes empty and the destination becomes the mover's colour.

Passing, staying put, moving or capturing an opponent's cell, moving a cancer
cell, and moving off the board are all illegal. Moving does not change how many
cells a player owns. Ownership of a cell never changes while it lives.

If the player whose turn it is has no legal move, that player loses
immediately. Only the player whose turn is next is tested (see §5).

## 3. The Life update

A round is three beats:

1. Black makes one move.
2. White makes one move.
3. **One simultaneous Life update** runs over the whole board, using the
   board as it stood after White's move, and the completed-round counter
   increases by one.

There is no Life update after Black's move. The only exception in timing is
that if Black's move leaves White with no legal move, White loses immediately
and no Life update occurs.

After White's move, play pauses before the Life update while both players
acknowledge in **The field**. Computer-controlled seats acknowledge
automatically; in Computer vs Computer both seats do so after the tempo delay.
No further move is accepted until both acknowledgements are recorded. The move
record keeps the board after White's move available as a **View before Life**
snapshot. While acknowledgements are pending, pressing **Space** acknowledges
for both humans in Human vs Human, and for the human side in Human vs Computer.

The update is Conway's Game of Life, B3/S23:

| Square before the update | Live Moore neighbours | Result |
| --- | ---: | --- |
| Live cell | 0–1 | Dies |
| Live cell | 2–3 | Survives, with unchanged type and owner |
| Live cell | 4–8 | Dies |
| Empty square | 0–2 or 4–8 | Stays empty |
| Empty square | 3 | Is born |

**Neighbour counts include every live cell**, regardless of whether it is
Black, White, or cancer. All squares are evaluated from the old board at the
same time, so births and deaths in one update do not affect each other.

### Type of a newborn

A birth always has exactly three live parents. Their types decide the newborn:

| Three live parents | Newborn |
| --- | --- |
| Black, Black, Black | Black |
| White, White, White | White |
| Cancer, Cancer, Cancer | Cancer |
| Any other combination (Black + White, Black + Cancer, White + Cancer, or all three types) | Cancer |

Three cancer parents are also cancer. Surviving cells never change colour or
type. Cancer cells cannot be moved by either player, but they count as live
neighbours, can die, can survive, and can reproduce like any other live cell.

## 4. Round limit

At most 511 rounds can be completed. The round-511 check happens after that
round's Life update has run. A match that is still unfinished at that point is
resolved without starting round 512.

There is no repetition draw and no other automatic draw.

## 5. Terminal checks, in order

### 5.1 After Black's move

1. Black's move is applied. No Life update runs.
2. White is now the player whose turn is next. If White has no legal move,
   White loses immediately: **Black wins, reason `no-legal-move`**. The round
   counter is unchanged.
3. Otherwise play continues with White's turn.

### 5.2 After White's move

1. White's move is applied.
2. One Life update runs.
3. The completed-round counter increases by one.
4. The following checks run in this exact order:

   1. **Extinction.**
      - Neither player has any cells left: **draw, reason `extinction`**.
      - Only Black has zero cells left: **White wins, reason `extinction`**.
      - Only White has zero cells left: **Black wins, reason `extinction`**.
      - Cancer cells do not count as cells of either player.
   2. **No legal move for the next player.** The next player is Black. If Black
      has no legal move, Black loses immediately: **White wins, reason
      `no-legal-move`**. This check is made for Black only.
   3. **Round limit.** If the completed-round counter has reached 511 and play
      has not ended above, the match is a **draw, reason `round-limit`**.
   4. Otherwise a new round starts with Black to move.

Terminal reasons are never overwritten after they are set. In particular, if
extinction occurs on round 511, the extinction result applies rather than the
round-limit draw.

### 5.3 Consequences worth knowing

- **The next-player rule.** At any check, if both players have no legal move,
  the player whose turn it is next loses. After White's move and the Life
  update the next player is Black; after Black's move the next player is White.
  A player's mobility is not tested while it is the other player's turn.
- **Round 511 with Black able to move.** After the final Life update, if both
  players still have cells and Black has a legal move, the match is a draw.
  White's mobility is not tested at that point; only Black is next.
- **Round 511 with Black unable to move.** Even on round 511, the no-move check
  comes before the round-limit draw, so Black loses and White wins if Black has
  no legal move and neither player is extinct.
- **Both extinct is still extinction.** Both gene pools can vanish together;
  that is an extinction draw even if the round counter is 511.
- **No-move victory without a Life tick.** If Black moves and leaves White
  immobile, the match ends before a Life update. The round count does not
  increase.

## 6. Reference state machine

State fields:

```ts
interface GameState {
  board: readonly (0 | 1 | 2 | 3)[]; // 225 squares, row-major; 0 empty, 1 A, 2 B, 3 cancer
  turn: "A" | "B";                   // who moves next (meaningful after finish too)
  round: number;                     // completed rounds
  status: "playing" | "finished";
  result: { winner: "A" | "B" | "draw"; reason: "extinction" | "no-legal-move" | "round-limit" } | null;
  lastMove: { from: number; to: number } | null; // for presentation/history only
}
```

`applyMove(state, move)` is pure and returns a new state:

```text
assert state is playing and move is legal
board = state.board with source emptied and destination set to mover's colour

if mover is A:
    next = state with board, turn = B, lastMove = move
    if !hasLegalMove(board, B):
        next.status = finished
        next.result = { winner: A, reason: "no-legal-move" }
    return next

if mover is B:
    return resolveAfterLife(evolveBoard(board), state.round + 1, move)

resolveAfterLife(board, round, lastMove):
    state = { board, turn: A, round, status: playing, result: null, lastMove }
    counts = counts of A-coloured and B-coloured cells on board
    if counts.A == 0 and counts.B == 0: finish draw, extinction
    if counts.A == 0:                   finish winner B, extinction
    if counts.B == 0:                   finish winner A, extinction
    if !hasLegalMove(board, A):         finish winner B, no-legal-move
    if round >= 511:                    finish draw, round-limit
    return state
```

`evolveBoard` applies the rules in §3 simultaneously. It is exported
separately so tests, analysis tools, and model authors can examine Life
updates in isolation.

## 7. Serialization and records

- `encodeBoard(board)` produces a 225-character digit string (`0` empty,
  `1` Black/A, `2` White/B, `3` cancer); `decodeBoard` validates and reverses
  it. See [`src/engine/board.ts`](../src/engine/board.ts).
- A finished or in-progress match can be downloaded from the **Move record**
  panel as `selfishgenes-record-v1` JSON. A record contains the engine/match
  format versions, the deterministic seed, the match configuration, the
  result, completed rounds, final population counts, the final board encoding,
  and every move with its actor and Life summary. See
  [`src/game/match.ts`](../src/game/match.ts).
- The arena harness writes the same records as JSON Lines with `--out`.

## 8. Presentation, history review and import

These affect only how a match is shown or loaded; they never alter the rules
above.

- **Flip board** rotates the view 180° (files O–A left to right, ranks 15–1
  top to bottom). Logical square names, `GameState`, legal moves, history, and
  records are unchanged. In the flipped view the arrow keys move focus in the
  direction shown on screen.
- **History review** uses `buildMatchTimeline(history)`: snapshot `k` is the
  logical position after the first `k` recorded moves, with snapshot `0` being
  the untouched opening position and snapshot `history.length` equal to the
  live state. Stepping, scrubbing, and replay show these snapshots on the board
  while the live match is frozen. Review is read-only. In a live Computer vs
  Computer match, auto-play pauses while an earlier snapshot is displayed and
  resumes when the user returns to latest.
- **Importing a record** validates a `selfishgenes-record-v1` object by
  replaying its entire move history with the pure engine. Every move, actor,
  round, Life summary, result annotation, final result, completed-round count,
  population count, and final board encoding must agree with that replay.
  Fields that fail validation cause the import to be rejected with a message;
  the current match is left untouched.
- A **valid in-progress record** is restored at its latest position with its
  saved configuration (mode, human side, agent choices, tempo) and seed, and
  play continues from there. A **valid finished record** is restored as a
  finished match and displayed at move 0 in history review; its result can be
  opened from the Gene pool panel. A successful import replaces the current
  match.
