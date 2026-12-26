import { MAX_ROUNDS, type Player } from "../engine";
import { actorFor, type Match } from "../game/match";
import { localizeActorLabel, useI18n } from "../i18n";

interface LifeAcknowledgementPanelProps {
  match: Match;
  onAcknowledge: (player: Player) => void;
}

const SEATS: readonly { player: Player; name: string; tone: "black" | "white" }[] = [
  { player: "A", name: "Black", tone: "black" },
  { player: "B", name: "White", tone: "white" },
];

/**
 * The board pauses after White's move so both sides can acknowledge before the
 * Life update runs. Computer seats acknowledge automatically through the
 * match scheduler; their controls remain disabled here.
 */
export function LifeAcknowledgementPanel({
  match,
  onAcknowledge,
}: LifeAcknowledgementPanelProps) {
  const { t } = useI18n();
  const pending = match.pendingLife;
  const shortcutHelp =
    pending && match.config.mode === "hvh"
      ? t("to acknowledge for both players.")
      : pending && match.config.mode === "hvc"
        ? t("to acknowledge for the human player.")
        : null;

  return (
    <section
      className={`life-gate${pending ? " is-pending" : " is-idle"}`}
      aria-labelledby="life-gate-title"
    >
      <div className="life-gate__copy">
        <p className="eyebrow">
          {pending
            ? t("Round {round} · after White's move", {
                round: Math.min(MAX_ROUNDS, match.game.round + 1),
              })
            : t("Between rounds")}
        </p>
        <h3 id="life-gate-title">
          {pending
            ? t("Life update pending")
            : t("Life update acknowledgement")}
        </h3>
        <p>
          {pending
            ? t(
                "The board shows the position after White's move. Both players must acknowledge before Life runs.",
              )
            : t(
                "After White moves, both players acknowledge here before the Life update runs.",
              )}
          {shortcutHelp ? (
            <>
              {" "}
              <span className="life-gate__shortcut">
                {t("Press")} <kbd>{t("Space")}</kbd> {shortcutHelp}
              </span>
            </>
          ) : null}
        </p>
      </div>
      <div
        className="life-gate__actions"
        role="group"
        aria-label={t("Life update acknowledgements")}
      >
        {SEATS.map(({ player, name, tone }) => {
          const actor = actorFor(match.config, player);
          const displayActor = localizeActorLabel(actor.label, t);
          const displayName = t(name);
          const accepted = pending?.[player] ?? false;
          const automatic = actor.kind === "computer";
          const disabled = !pending || accepted || automatic;
          return (
            <button
              key={player}
              type="button"
              className={`life-ack life-ack--${tone}${accepted ? " is-accepted" : ""}`}
              disabled={disabled}
              aria-label={t("{name} acknowledges Life update", { name: displayName })}
              aria-pressed={accepted}
              onClick={() => onAcknowledge(player)}
            >
              <span className={`record-disc record-disc--${tone}`} aria-hidden="true" />
              <span className="life-ack__copy">
                <small>
                  {displayName} · {displayActor}
                </small>
                <strong>
                  {accepted
                    ? t("Acknowledged")
                    : automatic
                      ? t("Automatic")
                      : pending
                        ? t("Acknowledge")
                        : t("Waiting for White")}
                </strong>
              </span>
              <span className="life-ack__mark" aria-hidden="true">
                {accepted ? "✓" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
