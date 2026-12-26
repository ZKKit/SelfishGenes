import { PLAYABLE_AGENTS } from "../ai";
import { BLACK, CANCER, WHITE } from "../engine";
import { ArrowRightIcon, BookIcon } from "./Icons";
import { Modal } from "./Modal";
import { PieceGlyph } from "./PieceGlyph";
import { RichText, useI18n } from "../i18n";

interface RulebookProps {
  open: boolean;
  onClose: () => void;
}

/** Complete, self-contained rules reference, including the confirmed edge cases. */
export function Rulebook({ open, onClose }: RulebookProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="rulebook-title"
      className="modal-card--rulebook"
      closeLabel={t("Close the field guide")}
    >
      <article className="rulebook">
        <header className="rulebook__header">
          <p className="eyebrow eyebrow--ink">
            <BookIcon className="eyebrow__icon" />
            {t("The field guide")}
          </p>
          <h2 id="rulebook-title">{t("How SelfishGenes works")}</h2>
          <p className="rulebook__lead">
            {t(
              "Two colonies share a 15 × 15 wooden board. On each turn you move one of your cells a single step. After both players have moved, Conway's Game of Life reshapes the whole board at once.",
            )}
          </p>
        </header>

        <ul className="cast-grid" aria-label={t("The three kinds of cell")}>
          <li className="cast-card">
            <PieceGlyph value={BLACK} className="cast-card__piece" />
            <div>
              <h3>{t("Black cells")}</h3>
              <p className="cast-card__meta">{t("Player A · moves first")}</p>
              <p>
                {t(
                  "Round black discs. A starts with 16 cells: four plus-shaped clusters without their centres in rows 1–3.",
                )}
              </p>
            </div>
          </li>
          <li className="cast-card">
            <PieceGlyph value={WHITE} className="cast-card__piece" />
            <div>
              <h3>{t("White cells")}</h3>
              <p className="cast-card__meta">{t("Player B · moves second")}</p>
              <p>
                {t(
                  "Round white discs. B starts with 20 cells: four X-shaped clusters in rows 13–15, including their centres.",
                )}
              </p>
            </div>
          </li>
          <li className="cast-card">
            <PieceGlyph value={CANCER} className="cast-card__piece" />
            <div>
              <h3>{t("Cancer cells")}</h3>
              <p className="cast-card__meta">{t("Neutral · owned by neither player")}</p>
              <p>
                {t(
                  "Grey octagons. Nobody can move them, but they count as neighbours and follow the same Life rules.",
                )}
              </p>
            </div>
          </li>
        </ul>

        <section className="rule-section" aria-labelledby="rule-turn">
          <span className="rule-section__number" aria-hidden="true">
            01
          </span>
          <div className="rule-section__body">
            <h3 id="rule-turn">{t("A turn is one small step.")}</h3>
            <p>
              <RichText
                text={t(
                  "Move exactly one cell you own to an **empty** square touching it. Touching means one of the eight surrounding squares: orthogonal or diagonal (Moore adjacency). You may not pass, stay put, leave the 15 × 15 board, move a cell you do not own, or capture. Ownership stays with you.",
                )}
              />
            </p>
            <div className="rule-callout">
              <strong>{t("No legal move?")}</strong>
              <span>
                {t(
                  "If it is your turn and none of your cells can step, you lose immediately.",
                )}
              </span>
            </div>
          </div>
        </section>

        <section className="rule-section" aria-labelledby="rule-round">
          <span className="rule-section__number" aria-hidden="true">
            02
          </span>
          <div className="rule-section__body">
            <h3 id="rule-round">{t("One round, three beats.")}</h3>
            <p>
              {t(
                "Black moves, White moves, then the whole board evolves once, simultaneously. That single Life update completes the round. There is no Life update before Black's opening move.",
              )}
            </p>
            <p>
              {t(
                "After White's move, play pauses before Life. Both players acknowledge in The field (computer seats acknowledge automatically; in Computer vs Computer both do after the tempo delay). The move record keeps that before-Life board available to view. While a Life update is pending, pressing Space acknowledges for both humans in Human vs Human, or for the human side in Human vs Computer.",
              )}
            </p>
            <div
              className="round-steps"
              aria-label={t(
                "Round sequence: Black moves, White moves, Life updates",
              )}
            >
              <div className="round-step">
                <span className="round-step__n">1</span>
                <PieceGlyph value={BLACK} className="round-step__piece" />
                <span>
                  <strong>{t("Black moves")}</strong>
                  <small>{t("one cell")}</small>
                </span>
              </div>
              <ArrowRightIcon className="round-steps__arrow" />
              <div className="round-step">
                <span className="round-step__n">2</span>
                <PieceGlyph value={WHITE} className="round-step__piece" />
                <span>
                  <strong>{t("White moves")}</strong>
                  <small>{t("one cell")}</small>
                </span>
              </div>
              <ArrowRightIcon className="round-steps__arrow" />
              <div className="round-step round-step--life">
                <span className="round-step__n">3</span>
                <span className="round-step__colony" aria-hidden="true">
                  <PieceGlyph value={BLACK} />
                  <PieceGlyph value={CANCER} />
                  <PieceGlyph value={WHITE} />
                </span>
                <span>
                  <strong>{t("Life update")}</strong>
                  <small>{t("whole board, once")}</small>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="rule-section" aria-labelledby="rule-life">
          <span className="rule-section__number" aria-hidden="true">
            03
          </span>
          <div className="rule-section__body">
            <h3 id="rule-life">{t("The four laws of Life.")}</h3>
            <div className="law-grid">
              <div className="law">
                <span className="law__when">{t("Live cell")}</span>
                <strong>{t("fewer than 2 live neighbours")}</strong>
                <span className="law__then">{t("dies of underpopulation")}</span>
              </div>
              <div className="law">
                <span className="law__when">{t("Live cell")}</span>
                <strong>{t("2 or 3 live neighbours")}</strong>
                <span className="law__then">{t("survives, colour unchanged")}</span>
              </div>
              <div className="law">
                <span className="law__when">{t("Live cell")}</span>
                <strong>{t("more than 3 live neighbours")}</strong>
                <span className="law__then">{t("dies of overpopulation")}</span>
              </div>
              <div className="law">
                <span className="law__when">{t("Empty square")}</span>
                <strong>{t("exactly 3 live neighbours")}</strong>
                <span className="law__then">{t("is born")}</span>
              </div>
            </div>
            <p className="rule-note">
              {t(
                "Every live neighbour counts, whatever its colour or type: Black, White, and cancer. The board is bounded, so squares beyond the edge never count — nothing wraps around.",
              )}
            </p>

            <div className="birth-board">
              <div className="birth-board__intro">
                <h4>{t("Who owns a newborn?")}</h4>
                <p>
                  {t(
                    "A birth has exactly three live parents. Their identities decide the newborn's type:",
                  )}
                </p>
              </div>
              <div className="birth-examples">
                <div className="birth-example">
                  <span className="birth-example__parents" aria-hidden="true">
                    <PieceGlyph value={BLACK} />
                    <PieceGlyph value={BLACK} />
                    <PieceGlyph value={BLACK} />
                  </span>
                  <ArrowRightIcon className="birth-example__arrow" />
                  <PieceGlyph value={BLACK} className="birth-example__child" />
                  <span className="birth-example__label">
                    <RichText
                      text={t("Three Black parents make a **Black cell**.")}
                    />
                  </span>
                </div>
                <div className="birth-example">
                  <span className="birth-example__parents" aria-hidden="true">
                    <PieceGlyph value={WHITE} />
                    <PieceGlyph value={WHITE} />
                    <PieceGlyph value={WHITE} />
                  </span>
                  <ArrowRightIcon className="birth-example__arrow" />
                  <PieceGlyph value={WHITE} className="birth-example__child" />
                  <span className="birth-example__label">
                    <RichText
                      text={t("Three White parents make a **White cell**.")}
                    />
                  </span>
                </div>
                <div className="birth-example">
                  <span className="birth-example__parents" aria-hidden="true">
                    <PieceGlyph value={BLACK} />
                    <PieceGlyph value={BLACK} />
                    <PieceGlyph value={WHITE} />
                  </span>
                  <ArrowRightIcon className="birth-example__arrow" />
                  <PieceGlyph value={CANCER} className="birth-example__child" />
                  <span className="birth-example__label">
                    <RichText
                      text={t("Any mixed parents make a **cancer cell**.")}
                    />
                  </span>
                </div>
                <div className="birth-example">
                  <span className="birth-example__parents" aria-hidden="true">
                    <PieceGlyph value={CANCER} />
                    <PieceGlyph value={CANCER} />
                    <PieceGlyph value={CANCER} />
                  </span>
                  <ArrowRightIcon className="birth-example__arrow" />
                  <PieceGlyph value={CANCER} className="birth-example__child" />
                  <span className="birth-example__label">
                    <RichText
                      text={t("Three cancer parents make a **cancer cell**.")}
                    />
                  </span>
                </div>
              </div>
              <p className="rule-note">
                {t(
                  "A cancer parent mixed with any other parent is a mixed set too, so it also produces cancer. Existing cells never change colour when they survive.",
                )}
              </p>
            </div>
          </div>
        </section>

        <section className="rule-section" aria-labelledby="rule-end">
          <span className="rule-section__number" aria-hidden="true">
            04
          </span>
          <div className="rule-section__body">
            <h3 id="rule-end">{t("How a match ends.")}</h3>
            <ol className="ending-list">
              <li>
                <RichText
                  text={t(
                    "**Extinction.** After a Life update, a player with no cells left loses. If both players have no cells left, it is a draw. Cancer cells never count as either player's cells.",
                  )}
                />
              </li>
              <li>
                <RichText
                  text={t(
                    "**No legal move.** When a player's turn begins without a legal move, that player loses immediately. Only the player whose turn is next is tested: White after Black moves, and Black after the Life update. If both players are immobile, the next player loses.",
                  )}
                />
              </li>
              <li>
                <RichText
                  text={t(
                    "**Round 511.** After round 511's Life update, if neither player has lost, the match ends in a draw.",
                  )}
                />
              </li>
            </ol>
            <div className="rule-callout rule-callout--strong">
              <strong>{t("On the final Life update")}</strong>
              <span>
                {t(
                  "Extinction is checked first, then a no-move loss for the next player, and only then the 511-round draw.",
                )}
              </span>
            </div>
          </div>
        </section>

        <section className="rule-section" aria-labelledby="rule-agents">
          <span className="rule-section__number" aria-hidden="true">
            05
          </span>
          <div className="rule-section__body">
            <h3 id="rule-agents">{t("The computer players.")}</h3>
            <p>
              <RichText
                text={t(
                  "Every computer player uses the same pluggable interface and sees only the current position and its legal moves. Drift, Starter, Sage, and Oracle are the handcrafted levels, from random play to a six-ply search. **Lineage** is the trained 15 × 15 neural agent: its policy and value network guide an MCTS search in the browser.",
                )}
              />
            </p>
            <ul className="agent-rules">
              {PLAYABLE_AGENTS.map((agent) => (
                <li key={agent.id}>
                  <div className="agent-rules__head">
                    <strong>{agent.name}</strong>
                    <span>{t(agent.tier)}</span>
                  </div>
                  <p>{t(`agent.${agent.name.toLowerCase()}.how`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <footer className="rulebook__footer">
          <p>
            <RichText
              text={t(
                "**With a keyboard:** arrow keys move around the board in the direction shown, Enter or Space selects and moves, and Esc clears a selection. **Flip board** rotates the view 180° without changing logical square names (columns A–O, rows 1–15) or any rule. Use the **Move record** timeline to step through earlier positions or replay the match; import a downloaded JSON record to resume an unfinished match or review a finished one.",
              )}
            />
          </p>
          <button type="button" className="btn btn--ink" onClick={onClose}>
            {t("Back to the board")}
          </button>
        </footer>
      </article>
    </Modal>
  );
}
