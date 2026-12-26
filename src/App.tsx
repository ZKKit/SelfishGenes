import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BLACK,
  MAX_ROUNDS,
  PLAYER_COLOR,
  WHITE,
  getLegalMoves,
  isLegalMove,
  squareName,
  type Move,
  type Player,
} from "./engine";
import {
  AI_THINKING_DELAY_MS,
  DEFAULT_MATCH_CONFIG,
  TEMPO_DELAY_MS,
  actorFor,
  actorForTurn,
  acknowledgeLife,
  buildBeforeLifeSnapshots,
  buildMatchTimeline,
  createInitialMatch,
  displayRound,
  playMatchMove,
  serializeMatchRecord,
  type HistoryEntry,
  type MatchConfig,
  type Tempo,
} from "./game/match";
import { restoreMatchFromRecord } from "./game/record";
import { createAgentContext, getAgent } from "./ai";
import { Board } from "./components/Board";
import {
  BookIcon,
  ChevronDownIcon,
  FlipBoardIcon,
  HistoryIcon,
  PauseIcon,
  PlayIcon,
} from "./components/Icons";
import {
  LANGUAGES,
  localizeActorLabel,
  localizedResultCopy,
  useI18n,
  type LanguageCode,
  type Translate,
} from "./i18n";
import { LivePanel } from "./components/LivePanel";
import { OutcomeDialog } from "./components/OutcomeDialog";
import { PieceGlyph } from "./components/PieceGlyph";
import { RecordPanel, type RecordNotice } from "./components/RecordPanel";
import { Rulebook } from "./components/Rulebook";
import { SetupPanel } from "./components/SetupPanel";

const EMPTY_TARGETS: ReadonlySet<number> = new Set<number>();
const REPLAY_STEP_MS = 550;
const MAX_RECORD_FILE_BYTES = 10 * 1024 * 1024;

function colorName(player: Player, t: Translate): string {
  return player === "A" ? t("Black") : t("White");
}

function sameConfig(left: MatchConfig, right: MatchConfig): boolean {
  return (
    left.mode === right.mode &&
    left.humanSide === right.humanSide &&
    left.computerAgent === right.computerAgent &&
    left.blackAgent === right.blackAgent &&
    left.whiteAgent === right.whiteAgent &&
    left.tempo === right.tempo
  );
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function abortableSleep(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

interface EventCopy {
  readonly label: string;
  readonly text: string;
}

function describeEvent(
  entry: HistoryEntry | undefined,
  beforeLife: boolean,
  t: Translate,
): EventCopy {
  if (!entry) {
    return {
      label: t("Opening position"),
      text: t("No Life update has happened yet. Black moves first."),
    };
  }

  const from = squareName(entry.move.from);
  const to = squareName(entry.move.to);
  const colour = colorName(entry.player, t);
  const actor = localizeActorLabel(entry.actorLabel, t);
  const moveSentence =
    entry.actorKind === "human" && entry.actorLabel !== "You"
      ? t("{color} moved from {from} to {to}.", { color: colour, from, to })
      : entry.actorLabel === "You"
        ? t("You moved {color} from {from} to {to}.", { color: colour, from, to })
        : t("{actor} moved {color} from {from} to {to}.", {
            actor,
            color: colour,
            from,
            to,
          });

  if (beforeLife) {
    return {
      label: t("Before Life update"),
      text: t("{move} The Life update has not run yet.", { move: moveSentence }),
    };
  }

  let lifeSentence = "";
  if (entry.evolution) {
    const { births, deaths, born } = entry.evolution;
    lifeSentence = t(
      "Life update: {births} {birthUnit} born, {deaths} {deathUnit} died.",
      {
        births,
        deaths,
        birthUnit: t(births === 1 ? "cell" : "cells"),
        deathUnit: t(deaths === 1 ? "cell" : "cells"),
      },
    );
    if (born.cancer > 0) {
      lifeSentence += ` ${t("{count} new cancer {unit}.", {
        count: born.cancer,
        unit: t(born.cancer === 1 ? "cell" : "cells"),
      })}`;
    }
  }

  if (entry.result) {
    const resultSentence = localizedResultCopy(entry.result, t).detail;
    if (lifeSentence) {
      return {
        label: t("Life update · match complete"),
        text: `${lifeSentence} ${resultSentence}`,
      };
    }
    return {
      label: t(entry.result.winner === "draw" ? "Match drawn" : "Match complete"),
      text: `${moveSentence} ${resultSentence}`,
    };
  }

  if (lifeSentence) {
    return { label: t("Life update"), text: lifeSentence };
  }
  if (entry.player === "B" && !entry.evolution && !entry.result) {
    return {
      label: t("Life update pending"),
      text: t("{move} Both players must acknowledge before the Life update runs.", {
        move: moveSentence,
      }),
    };
  }
  return {
    label: t("Move {ply} · Round {round}", { ply: entry.ply, round: entry.round }),
    text: moveSentence,
  };
}

export default function App() {
  const { language, setLanguage, t } = useI18n();
  const [draft, setDraft] = useState<MatchConfig>(DEFAULT_MATCH_CONFIG);
  const [match, setMatch] = useState(() => createInitialMatch(DEFAULT_MATCH_CONFIG));
  const [selected, setSelected] = useState<number | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [autoRunning, setAutoRunning] = useState(true);
  const [stepSignal, setStepSignal] = useState(0);
  const [rulebookOpen, setRulebookOpen] = useState(false);
  const [outcomeOpen, setOutcomeOpen] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [viewBeforeLifePly, setViewBeforeLifePly] = useState<number | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [importNotice, setImportNotice] = useState<RecordNotice | null>(null);
  const stepOnceRef = useRef(false);
  const suppressOutcomeAutoOpenRef = useRef(false);

  const game = match.game;
  const totalPlies = match.history.length;
  const timeline = useMemo(() => buildMatchTimeline(match.history), [match.history]);
  const beforeLifeSnapshots = useMemo(
    () => buildBeforeLifeSnapshots(match.history),
    [match.history],
  );
  const viewPly =
    reviewPly === null ? totalPlies : Math.max(0, Math.min(reviewPly, totalPlies));
  const showingBeforeLife = viewBeforeLifePly === viewPly && viewPly > 0;
  const isReviewing = viewPly < totalPlies || showingBeforeLife;
  const displayedGame = showingBeforeLife
    ? (beforeLifeSnapshots.get(viewPly) ?? timeline[viewPly] ?? game)
    : isReviewing
      ? (timeline[viewPly] ?? game)
      : game;
  const viewEntry = viewPly > 0 ? match.history[viewPly - 1] : undefined;
  const activePly = viewPly > 0 ? viewPly : null;
  const pendingLife = match.pendingLife;
  const isCvC = match.config.mode === "cvc";
  const currentActor =
    !pendingLife && game.status === "playing" ? actorForTurn(match.config, game) : null;
  const humanCanAct =
    !isReviewing && !pendingLife && currentActor?.kind === "human" && !isThinking;
  const dirty = !sameConfig(draft, match.config);
  const eventInfo = describeEvent(
    viewEntry,
    showingBeforeLife || (pendingLife !== null && !isReviewing),
    t,
  );

  const legalMoves = useMemo(
    () => (humanCanAct ? getLegalMoves(displayedGame) : []),
    [displayedGame, humanCanAct],
  );

  const targets = useMemo<ReadonlySet<number>>(() => {
    if (!humanCanAct || selected === null) return EMPTY_TARGETS;
    return new Set(
      legalMoves.filter((move) => move.from === selected).map((move) => move.to),
    );
  }, [humanCanAct, legalMoves, selected]);

  // Each new game snapshot clears a pending selection. A finished snapshot also
  // raises the result certificate, closing the rulebook if it was being read as
  // a computer-vs-computer match ended behind it.
  useEffect(() => {
    setSelected(null);
    if (match.game.status === "finished") {
      if (suppressOutcomeAutoOpenRef.current) {
        suppressOutcomeAutoOpenRef.current = false;
        setOutcomeOpen(false);
      } else {
        setOutcomeOpen(true);
      }
      setRulebookOpen(false);
    } else {
      suppressOutcomeAutoOpenRef.current = false;
      setOutcomeOpen(false);
    }
  }, [match.game]);

  // Computer turn scheduler. Every effect run owns one AbortController; changing
  // the position, match settings, pause state, or stepping aborts stale work.
  useEffect(() => {
    const scheduledGame = match.game;
    if (match.pendingLife) {
      setIsThinking(false);
      return;
    }
    if (scheduledGame.status !== "playing") {
      setIsThinking(false);
      return;
    }
    if (isReviewing) {
      setIsThinking(false);
      return;
    }

    const actor = actorForTurn(match.config, scheduledGame);
    if (actor.kind === "human") {
      setIsThinking(false);
      return;
    }

    const computerMode = match.config.mode === "cvc";
    const manualStep = computerMode && stepOnceRef.current;
    if (computerMode && !autoRunning && !manualStep) {
      setIsThinking(false);
      return;
    }
    const computerAgentId = actor.agentId;
    if (manualStep) stepOnceRef.current = false;

    const controller = new AbortController();
    let active = true;
    const seed = match.seed;
    const ply = match.history.length;
    const delay = computerMode
      ? TEMPO_DELAY_MS[match.config.tempo]
      : AI_THINKING_DELAY_MS;

    setIsThinking(true);
    setAiError(null);

    async function chooseAndCommit(): Promise<void> {
      try {
        await abortableSleep(delay, controller.signal);
        controller.signal.throwIfAborted();

        const agent = getAgent(computerAgentId);
        const moves = getLegalMoves(scheduledGame);
        const context = createAgentContext({
          seed,
          ply,
          turn: scheduledGame.turn,
          round: scheduledGame.round,
          signal: controller.signal,
        });
        const move = await agent.chooseMove(
          { state: scheduledGame, legalMoves: moves },
          context,
        );
        controller.signal.throwIfAborted();
        if (!active) return;
        if (!isLegalMove(scheduledGame, move)) {
          throw new Error(`${actor.label} returned a move that is not legal.`);
        }

        setImportNotice(null);
        setMatch((previous) => {
          if (
            previous.game !== scheduledGame ||
            previous.seed !== seed ||
            previous.history.length !== ply
          ) {
            return previous;
          }
          return playMatchMove(previous, move);
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;
        setIsThinking(false);
        setAiError(error instanceof Error ? error.message : String(error));
      }
    }

    void chooseAndCommit();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    match.game,
    match.pendingLife,
    match.config,
    match.seed,
    match.history.length,
    autoRunning,
    stepSignal,
    isReviewing,
  ]);

  // After White's move, computer seats acknowledge the pending Life update
  // automatically. In CvC both do so after the tempo delay; Pause and Step
  // control this phase just like a computer move.
  useEffect(() => {
    const pending = match.pendingLife;
    if (!pending || isReviewing) return;
    const computerPlayers = (["A", "B"] as const).filter(
      (player) =>
        actorFor(match.config, player).kind === "computer" && !pending[player],
    );
    if (computerPlayers.length === 0) return;

    const computerMode = match.config.mode === "cvc";
    const manualStep = computerMode && stepOnceRef.current;
    if (computerMode && !autoRunning && !manualStep) return;
    if (manualStep) stepOnceRef.current = false;

    const controller = new AbortController();
    let active = true;
    const delay = computerMode
      ? TEMPO_DELAY_MS[match.config.tempo]
      : AI_THINKING_DELAY_MS;

    async function acknowledgeAutomatically(): Promise<void> {
      try {
        await abortableSleep(delay, controller.signal);
        controller.signal.throwIfAborted();
        if (!active) return;
        setMatch((previous) => {
          if (!previous.pendingLife) return previous;
          let next = previous;
          for (const player of computerPlayers) {
            if (
              next.pendingLife &&
              !next.pendingLife[player] &&
              actorFor(previous.config, player).kind === "computer"
            ) {
              next = acknowledgeLife(next, player);
            }
          }
          return next;
        });
      } catch (error) {
        if (!active || isAbortError(error)) return;
        setAiError(error instanceof Error ? error.message : String(error));
      }
    }

    void acknowledgeAutomatically();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    match.pendingLife,
    match.config,
    autoRunning,
    stepSignal,
    isReviewing,
  ]);

  // History replay advances the displayed snapshot, never the live game.
  useEffect(() => {
    if (!isReplaying) return;
    if (totalPlies === 0 || viewPly >= totalPlies) {
      setIsReplaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const next = viewPly + 1;
      if (next >= totalPlies) {
        setIsReplaying(false);
        setReviewPly(null);
      } else {
        setReviewPly(next);
      }
    }, REPLAY_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [isReplaying, totalPlies, viewPly]);

  const updateDraft = useCallback((patch: Partial<MatchConfig>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const startNewMatch = useCallback((nextConfig: MatchConfig) => {
    stepOnceRef.current = false;
    suppressOutcomeAutoOpenRef.current = false;
    setDraft(nextConfig);
    setSelected(null);
    setAutoRunning(true);
    setOutcomeOpen(false);
    setIsThinking(false);
    setAiError(null);
    setReviewPly(null);
    setViewBeforeLifePly(null);
    setIsReplaying(false);
    setImportNotice(null);
    setMatch(createInitialMatch(nextConfig));
  }, []);

  const handleToggleAuto = useCallback(() => {
    setAutoRunning((current) => !current);
  }, []);

  const handleFlip = useCallback(() => {
    setFlipped((current) => !current);
  }, []);

  const handleStep = useCallback(() => {
    stepOnceRef.current = true;
    setAutoRunning(false);
    setStepSignal((value) => value + 1);
  }, []);

  const handleAcknowledgeLife = useCallback((player: Player) => {
    setSelected(null);
    setMatch((previous) => {
      if (
        !previous.pendingLife ||
        previous.pendingLife[player] ||
        actorFor(previous.config, player).kind !== "human"
      ) {
        return previous;
      }
      return acknowledgeLife(previous, player);
    });
  }, []);

  const handleSpaceAcknowledge = useCallback(() => {
    setSelected(null);
    setMatch((previous) => {
      if (!previous.pendingLife) return previous;
      let next = previous;
      for (const player of ["A", "B"] as const) {
        if (
          next.pendingLife?.[player] === false &&
          actorFor(previous.config, player).kind === "human"
        ) {
          next = acknowledgeLife(next, player);
        }
      }
      return next;
    });
  }, []);

  // Space is the Life acknowledgement shortcut while the board is waiting.
  // It acknowledges both seats in HvH and the human seat in HvC.
  useEffect(() => {
    if (!match.pendingLife || isReviewing || rulebookOpen || outcomeOpen) return;
    function onSpaceAcknowledgement(event: KeyboardEvent) {
      if (
        (event.code !== "Space" && event.key !== " ") ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
      }
      const pending = match.pendingLife;
      if (!pending) return;
      const humanAcknowledges = (["A", "B"] as const).some(
        (player) => actorFor(match.config, player).kind === "human" && !pending[player],
      );
      if (!humanAcknowledges) return;
      event.preventDefault();
      event.stopPropagation();
      handleSpaceAcknowledge();
    }
    window.addEventListener("keydown", onSpaceAcknowledgement, true);
    return () => window.removeEventListener("keydown", onSpaceAcknowledgement, true);
  }, [
    match.pendingLife,
    match.config,
    isReviewing,
    rulebookOpen,
    outcomeOpen,
    handleSpaceAcknowledge,
  ]);

  const handleChangeTempo = useCallback((tempo: Tempo) => {
    setDraft((previous) => ({ ...previous, tempo }));
    setMatch((previous) => ({
      ...previous,
      config: { ...previous.config, tempo },
    }));
  }, []);

  const handleSelect = useCallback((index: number) => {
    setSelected((current) => (current === index ? null : index));
  }, []);

  const handleMove = useCallback(
    (move: Move) => {
      if (!humanCanAct || !isLegalMove(match.game, move)) return;
      const expectedGame = match.game;
      setSelected(null);
      setImportNotice(null);
      setMatch((previous) =>
        previous.game === expectedGame ? playMatchMove(previous, move) : previous,
      );
    },
    [humanCanAct, match.game],
  );

  const seekToPly = useCallback(
    (ply: number) => {
      const total = match.history.length;
      const target = Math.max(0, Math.min(total, Math.floor(ply)));
      setIsReplaying(false);
      setSelected(null);
      setViewBeforeLifePly(null);
      setReviewPly(target >= total ? null : target);
    },
    [match.history.length],
  );

  const handleViewBeforeLife = useCallback(
    (ply: number | null) => {
      setIsReplaying(false);
      setSelected(null);
      if (ply === null) {
        setViewBeforeLifePly(null);
        return;
      }
      const total = match.history.length;
      const target = Math.max(0, Math.min(total, Math.floor(ply)));
      setReviewPly(target >= total ? null : target);
      setViewBeforeLifePly(target > 0 ? target : null);
    },
    [match.history.length],
  );

  const handlePlayToggle = useCallback(() => {
    if (match.history.length === 0) return;
    if (isReplaying) {
      setIsReplaying(false);
      return;
    }
    setSelected(null);
    setViewBeforeLifePly(null);
    if (viewPly >= totalPlies) setReviewPly(0);
    setIsReplaying(true);
  }, [isReplaying, match.history.length, totalPlies, viewPly]);

  const handleReturnToLatest = useCallback(() => {
    setIsReplaying(false);
    setSelected(null);
    setViewBeforeLifePly(null);
    setReviewPly(null);
  }, []);

  const handleImportFile = useCallback(async (file: File) => {
    setImportNotice(null);
    if (file.size > MAX_RECORD_FILE_BYTES) {
      setImportNotice({
        tone: "error",
        text: t("Could not import record: the file is larger than 10 MB."),
      });
      return;
    }

    let raw: unknown;
    try {
      let text = await file.text();
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      raw = JSON.parse(text) as unknown;
    } catch {
      setImportNotice({
        tone: "error",
        text: t("Could not import record: the file is not valid JSON."),
      });
      return;
    }

    try {
      const imported = restoreMatchFromRecord(raw);
      const importedGame = imported.match;
      const moves = importedGame.history.length;
      const rounds = importedGame.game.round;

      suppressOutcomeAutoOpenRef.current = imported.wasFinished;
      stepOnceRef.current = false;
      setDraft(importedGame.config);
      setMatch(importedGame);
      setSelected(null);
      setIsThinking(false);
      setAiError(null);
      setOutcomeOpen(false);
      setRulebookOpen(false);
      setIsReplaying(false);
      setViewBeforeLifePly(null);
      setAutoRunning(!imported.wasFinished);
      setReviewPly(imported.wasFinished ? 0 : null);

      if (imported.wasFinished) {
        setImportNotice({
          tone: "success",
          text: t(
            "Record imported: finished match of {moves} {moveUnit} across {rounds} completed {roundUnit}. Use Play replay or the timeline to step through it.",
            {
              moves,
              rounds,
              moveUnit: t(moves === 1 ? "move" : "moves"),
              roundUnit: t(rounds === 1 ? "round" : "rounds"),
            },
          ),
        });
      } else {
        const continuing =
          importedGame.config.mode === "cvc"
            ? t("Auto-play resumes from move {moves}.", { moves })
            : moves === 0
              ? t("Continue playing; the timeline appears after the first move.")
              : t("Continue playing, or use the timeline to review.");
        setImportNotice({
          tone: "success",
          text: t("Record imported: match in progress at move {moves}. {continuing}", {
            moves,
            continuing,
          }),
        });
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setImportNotice({
        tone: "error",
        text: t("Could not import record: {detail}", { detail }),
      });
    }
  }, [t]);

  const handleDownloadRecord = useCallback(() => {
    const record = serializeMatchRecord(match);
    const blob = new Blob([JSON.stringify(record, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const seedLabel = match.seed.toString(16).padStart(8, "0");
    anchor.href = url;
    anchor.download = `selfishgenes-${seedLabel}-r${match.game.round}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [match]);

  const display = displayRound(displayedGame);
  const viewResult = displayedGame.result;
  const showLifePair =
    showingBeforeLife ||
    (!isReviewing && pendingLife !== null) ||
    (displayedGame.status === "finished" && viewResult?.winner === "draw");
  const pendingHumans = pendingLife
    ? (["A", "B"] as const).filter(
        (player) =>
          actorFor(match.config, player).kind === "human" &&
          !pendingLife[player],
      )
    : [];

  let hint: string;
  if (isReviewing) {
    if (showingBeforeLife) {
      hint = t(
        "History review at move {view} of {total}, before the Life update. Return to latest to continue the match.",
        { view: viewPly, total: totalPlies },
      );
    } else {
      hint =
        viewPly === 0
          ? t(
              "History review at the opening position. Press Play replay or step through the timeline.",
            )
          : t(
              "History review at move {view} of {total}. Return to latest to continue the match.",
              { view: viewPly, total: totalPlies },
            );
    }
  } else if (game.status === "finished") {
    hint = t("Match complete. Review the board or start a new match.");
  } else if (aiError) {
    hint = t("The computer player could not move. Start a new match to continue.");
  } else if (pendingLife) {
    if (isCvC && !autoRunning) {
      hint = t("Auto-play is paused. Resume or step to acknowledge the Life update.");
    } else if (pendingHumans.length === 0) {
      hint = t("Computer players are acknowledging the Life update…");
    } else if (pendingHumans.length === 2) {
      hint = t("Both players must acknowledge the Life update before play continues.");
    } else {
      hint = t("{color} must acknowledge the Life update before play continues.", {
        color: colorName(pendingHumans[0] as Player, t),
      });
    }
  } else if (isCvC && !autoRunning && !isThinking) {
    hint = t("Auto-play is paused. Resume, or step one move at a time.");
  } else if (isThinking && currentActor?.kind === "computer") {
    hint = t("{actor} is choosing a move…", { actor: currentActor.label });
  } else if (humanCanAct) {
    if (selected === null) {
      hint =
        match.config.mode === "hvh"
          ? t(
              "{color} to move. Select one of its cells, then a marked square.",
              { color: colorName(game.turn, t) },
            )
          : t("Your move. Select one of your cells, then a marked square.");
    } else if (targets.size === 0) {
      hint = t("That cell has no empty neighbour. Select another cell.");
    } else {
      hint = t("Choose a marked square, or select the cell again to deselect.");
    }
  } else if (currentActor?.kind === "computer") {
    hint = t("{actor} is preparing to move…", { actor: currentActor.label });
  } else {
    hint = "";
  }

  let turnTitle: string;
  if (showingBeforeLife) turnTitle = t("Before Life update");
  else if (!isReviewing && pendingLife) turnTitle = t("Life update pending");
  else if (displayedGame.status === "playing") {
    turnTitle = t("{color} to move", { color: colorName(displayedGame.turn, t) });
  } else if (viewResult?.winner === "draw") turnTitle = t("Match drawn");
  else if (viewResult) {
    turnTitle = t("{color} wins", { color: colorName(viewResult.winner, t) });
  } else turnTitle = t("Match complete");

  let turnChip;
  if (isReviewing) {
    turnChip = (
      <span className="turn-chip turn-chip--review">
        <HistoryIcon aria-hidden="true" />
        {showingBeforeLife ? t("Reviewing · before Life") : t("Reviewing")}
      </span>
    );
  } else if (game.status === "finished") {
    turnChip = (
      <span className="turn-chip turn-chip--complete">
        <span className="turn-chip__dot" aria-hidden="true" />
        {t("Match complete")}
      </span>
    );
  } else if (aiError) {
    turnChip = (
      <span className="turn-chip turn-chip--error">
        <span className="turn-chip__dot" aria-hidden="true" />
        {t("Computer stalled")}
      </span>
    );
  } else if (isThinking && currentActor?.kind === "computer") {
    turnChip = (
      <span className="turn-chip turn-chip--thinking" role="status">
        <span className="spinner" aria-hidden="true" />
        {t("{actor} is thinking", { actor: currentActor.label })}
      </span>
    );
  } else if (humanCanAct) {
    turnChip = (
      <span className="turn-chip turn-chip--human">
        <span className="turn-chip__dot" aria-hidden="true" />
        {match.config.mode === "hvh" ? t("Human turn") : t("Your move")}
      </span>
    );
  } else if (isCvC && !autoRunning) {
    turnChip = (
      <span className="turn-chip turn-chip--paused">
        <PauseIcon aria-hidden="true" />
        {t("Paused")}
      </span>
    );
  } else if (pendingLife) {
    turnChip = (
      <span className="turn-chip turn-chip--life" role="status">
        <span className="turn-chip__dot" aria-hidden="true" />
        {t("Life update pending")}
      </span>
    );
  } else {
    turnChip = (
      <span className="turn-chip turn-chip--auto">
        <PlayIcon aria-hidden="true" />
        {t("Auto-play")}
      </span>
    );
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t("Skip to the game")}
      </a>

      <header className="site-header">
        <div className="brand">
          <img className="brand__mark" src="/favicon.svg" alt="" width={46} height={46} />
          <div className="brand__copy">
            <h1 className="brand__name">
              Selfish<span>Genes</span>
            </h1>
            <p className="brand__tag">{t("A game of cellular survival")}</p>
          </div>
        </div>
        <div className="header-actions">
          <span className="header-chip">15 × 15 · B3/S23</span>
          <label className="language-picker">
            <span className="sr-only">{t("Language")}</span>
            <span className="select-shell">
              <select
                aria-label={t("Language")}
                value={language}
                onChange={(event) => setLanguage(event.target.value as LanguageCode)}
              >
                {LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="select-shell__chevron" aria-hidden="true" />
            </span>
          </label>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setRulebookOpen(true)}
            aria-haspopup="dialog"
          >
            <BookIcon />
            <span>{t("Field guide")}</span>
          </button>
        </div>
      </header>

      <main className="workspace" id="main" tabIndex={-1}>
        <section className="arena" aria-label={t("Board and current turn")}>
          <div className="turnbar">
            <div className="turnbar__identity">
              <span className="turnbar__icon" aria-hidden="true">
                {showLifePair ? (
                  <span className="turnbar__draw-pair">
                    <PieceGlyph value={BLACK} />
                    <PieceGlyph value={WHITE} />
                  </span>
                ) : (
                  <PieceGlyph
                    value={
                      PLAYER_COLOR[
                        displayedGame.status === "finished" &&
                        viewResult &&
                        viewResult.winner !== "draw"
                          ? viewResult.winner
                          : displayedGame.turn
                      ]
                    }
                    className="turnbar__piece"
                  />
                )}
              </span>
              <div>
                <p className="eyebrow">
                  {t("Round {round} / {max}", { round: display, max: MAX_ROUNDS })}
                </p>
                <p className="turnbar__title">{turnTitle}</p>
              </div>
            </div>
            <div className="turnbar__aside">
              {turnChip}
              <button
                type="button"
                className={`btn btn--flip${flipped ? " is-flipped" : ""}`}
                aria-label={t("Flip board")}
                aria-pressed={flipped}
                title={
                  flipped
                    ? t("Return row 1 to the top")
                    : t("Rotate the board 180°")
                }
                onClick={handleFlip}
              >
                <FlipBoardIcon />
                <span className="flip-button__text">{t("Flip board")}</span>
              </button>
            </div>
          </div>

          {isReviewing ? (
            <div className="review-banner">
              <span className="review-banner__tag">
                <HistoryIcon aria-hidden="true" />
                {t("History review")}
              </span>
              <span className="review-banner__text">
                {t("Move {view} of {total}.", { view: viewPly, total: totalPlies })}{" "}
                {showingBeforeLife
                  ? t("Showing the board after White's move, before the Life update.")
                  : game.status === "playing"
                    ? t("Live play is paused while you review.")
                    : t("Viewing an earlier position.")}
              </span>
              <button
                type="button"
                className="btn btn--soft review-banner__button"
                onClick={handleReturnToLatest}
              >
                {t("Return to latest")}
              </button>
            </div>
          ) : null}

          <Board
            game={displayedGame}
            selected={selected}
            targets={targets}
            interactive={humanCanAct}
            flipped={flipped}
            onSelect={handleSelect}
            onMove={handleMove}
            onClear={() => setSelected(null)}
          />

          <div className="arena-footer">
            <div className="latest-event">
              <div className="latest-event__copy">
                <span className="eyebrow">{eventInfo.label}</span>
                <p className="latest-event__text" aria-live="polite" aria-atomic="true">
                  {eventInfo.text}
                </p>
              </div>
            </div>
            <p className="turn-hint">{hint}</p>
          </div>
        </section>

        <aside className="sidebar" aria-label={t("Match setup and live information")}>
          <SetupPanel
            draft={draft}
            onChange={updateDraft}
            onStart={() => startNewMatch(draft)}
            dirty={dirty}
          />
          <LivePanel
            match={match}
            game={displayedGame}
            isReviewing={isReviewing}
            isThinking={isThinking}
            autoRunning={autoRunning}
            onToggleAuto={handleToggleAuto}
            onStep={handleStep}
            onChangeTempo={handleChangeTempo}
            onAcknowledgeLife={handleAcknowledgeLife}
            onViewResult={() => setOutcomeOpen(true)}
            aiError={aiError}
          />
          <RecordPanel
            history={match.history}
            viewPly={viewPly}
            activePly={activePly}
            isReplaying={isReplaying}
            onSeek={seekToPly}
            onPlayToggle={handlePlayToggle}
            onDownload={handleDownloadRecord}
            onImportFile={handleImportFile}
            notice={importNotice}
            beforeLifePly={showingBeforeLife ? viewPly : null}
            onViewBeforeLife={handleViewBeforeLife}
          />
        </aside>
      </main>

      <footer className="site-footer">
        <p>
          <span>{t("15 × 15 bounded board")}</span>
          <i aria-hidden="true">·</i>
          <span>{t("Conway B3/S23")}</span>
          <i aria-hidden="true">·</i>
          <span>{t("{round}-round horizon", { round: MAX_ROUNDS })}</span>
        </p>
      </footer>

      <Rulebook open={rulebookOpen} onClose={() => setRulebookOpen(false)} />
      <OutcomeDialog
        open={outcomeOpen && game.status === "finished"}
        match={match}
        onPlayAgain={() => startNewMatch(draft)}
        onReview={() => setOutcomeOpen(false)}
      />
    </div>
  );
}
