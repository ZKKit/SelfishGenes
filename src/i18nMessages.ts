import zhCN from "./i18n/zh-CN";
import zhTW from "./i18n/zh-TW";
import fr from "./i18n/fr";
import es from "./i18n/es";
import la from "./i18n/la";

export type LanguageCode = "en" | "zh-CN" | "zh-TW" | "fr" | "es" | "la";

export const MESSAGES: Record<LanguageCode, Record<string, string>> = {
  en: {
    "agent.drift.blurb":
      "Picks a random legal move. Unpredictable, occasionally brilliant.",
    "agent.drift.how":
      "Drift samples uniformly from the legal moves using the match's deterministic RNG. It is the baseline for testing and a gentle first opponent.",
    "agent.starter.blurb":
      "Two-ply minimax. Material, mobility, and cancer exposure.",
    "agent.starter.how":
      "Starter applies every legal move, then lets the opponent choose their best reply. It keeps the move with the best worst-case handcrafted score and searches two plies deep.",
    "agent.sage.blurb":
      "Four-ply alpha-beta search. Assumes the opponent finds their best answer.",
    "agent.sage.how":
      "Sage ranks every legal move with the handcrafted evaluation, keeps the strongest 48 candidates, and searches four plies deep with alpha-beta pruning. At deeper nodes it keeps the best 4 ordered continuations so the search stays responsive. It stops at once on a forced win.",
    "agent.oracle.blurb":
      "Six-ply iterative-deepening search. Looks a full round further than Sage.",
    "agent.oracle.how":
      "Oracle deepens its alpha-beta search from two to 6 plies, keeping the strongest 48 root candidates and the best 4 ordered continuations at each deeper node. Each pass reorders those root candidates using the previous pass's scores, so the deepest search reaches stronger lines. It stops at once on a forced win.",
    "agent.lineage.blurb":
      "AlphaZero-style policy/value network with PUCT Monte Carlo tree search.",
    "agent.lineage.how":
      "Lineage is the trained neural agent. It encodes the position from the side-to-move's perspective, runs PUCT MCTS guided by the policy/value network, and plays the most-visited move. This checkpoint is searched locally in the browser with 48 simulations per move.",
  },
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  fr,
  es,
  la,
};
