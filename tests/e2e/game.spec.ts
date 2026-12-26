import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

let runtimeErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") runtimeErrors.push(`console: ${message.text()}`);
  });
  await page.goto("/");
});

test.afterEach(() => {
  expect(runtimeErrors, "the browser console must stay clean").toEqual([]);
});

function cell(page: Page, label: RegExp) {
  return page.getByRole("button", { name: label });
}

function lifeGate(page: Page) {
  return page.locator(".live-panel .life-gate");
}

async function expectLifeGateIdle(page: Page) {
  const gate = lifeGate(page);
  await expect(gate).toBeVisible();
  await expect(gate.locator(".life-gate__copy h3")).toHaveText(
    "Life update acknowledgement",
  );
  await expect(
    gate.getByRole("button", { name: "Black acknowledges Life update" }),
  ).toBeDisabled();
  await expect(
    gate.getByRole("button", { name: "White acknowledges Life update" }),
  ).toBeDisabled();
}

async function acknowledgeBoth(page: Page) {
  const gate = lifeGate(page);
  await expect(gate).toBeVisible();
  await gate.getByRole("button", { name: "Black acknowledges Life update" }).click();
  await gate.getByRole("button", { name: "White acknowledges Life update" }).click();
  await expectLifeGateIdle(page);
}

async function maxRankMisalignment(page: Page): Promise<number> {
  return page.evaluate(() => {
    const labels = Array.from(document.querySelectorAll(".board-ranks--left span"));
    const cells = Array.from(document.querySelectorAll(".board-field .cell"));
    let worst = 0;
    for (const label of labels) {
      const rank = Number(label.textContent);
      const rowCell = cells.find((item) =>
        item.getAttribute("aria-label")?.startsWith(`A${rank},`),
      );
      if (!rowCell) return 999;
      const labelBox = label.getBoundingClientRect();
      const cellBox = rowCell.getBoundingClientRect();
      const delta = Math.abs(
        labelBox.top + labelBox.height / 2 - (cellBox.top + cellBox.height / 2),
      );
      worst = Math.max(worst, delta);
    }
    return worst;
  });
}

test("opens with the full 15×15 opening and plays a complete human round", async ({ page }) => {
  await expect(page).toHaveTitle(/SelfishGenes/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("SelfishGenes");
  await expect(page.locator(".board-field .cell")).toHaveCount(225);
  await expect(page.locator(".board-field .piece-glyph--black")).toHaveCount(16);
  await expect(page.locator(".board-field .piece-glyph--white")).toHaveCount(20);
  await expect(page.locator(".board-field .piece-glyph--cancer")).toHaveCount(0);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".record-empty")).toBeVisible();
  await expectLifeGateIdle(page);

  // Black: C2 → C3. There must be six legal targets and no Life update yet.
  await cell(page, /^C2, Black cell, selectable/).click();
  await expect(page.locator(".target-marker")).toHaveCount(6);
  await expect(page.locator(".cell--selected")).toHaveCount(1);
  await cell(page, /^C3, empty, legal destination/).click();

  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".record-entry")).toHaveCount(1);
  await expect(page.locator(".record-entry").first()).toContainText("C2");
  await expect(page.locator(".record-entry").first()).toContainText("C3");
  await expect(page.locator(".record-life")).toHaveCount(0);
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");

  // White: C13 → C12. The round's single Life update now happens.
  await cell(page, /^C13, White cell, selectable/).click();
  await expect(page.locator(".target-marker")).toHaveCount(7);
  await cell(page, /^C12, empty, legal destination/).click();

  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(lifeGate(page)).toBeVisible();
  await expect(page.locator(".turn-chip--life")).toContainText("Life update pending");
  await expect(page.locator(".record-entry")).toHaveCount(2);
  await expect(page.locator(".record-life--pending")).toContainText("Awaiting acknowledgement");
  await expect(page.locator(".latest-event__text")).toContainText("Life update has not run yet");
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".pop-row__count")).toHaveText(["16", "20", "0"]);
  await expect(page.locator(".turn-hint")).toContainText("Both players must acknowledge");
  await expect(page.locator(".cell--own")).toHaveCount(0);

  const blackAck = lifeGate(page).getByRole("button", {
    name: "Black acknowledges Life update",
  });
  await blackAck.click();
  await expect(blackAck).toBeDisabled();
  await expect(blackAck).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(page.locator(".turn-hint")).toContainText("White must acknowledge");
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".record-life--pending")).toContainText("Awaiting acknowledgement");

  await lifeGate(page)
    .getByRole("button", { name: "White acknowledges Life update" })
    .click();
  await expectLifeGateIdle(page);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".record-life")).toHaveCount(1);
  await expect(page.locator(".record-life--pending")).toHaveCount(0);
  await expect(page.locator(".record-life")).toContainText("+17 born");
  await expect(page.locator(".record-life")).toContainText("−21 died");
  await expect(page.locator(".latest-event__text")).toContainText("Life update:");
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);
  await expect(page.locator(".turn-hint")).toContainText("Select one of its cells");

  // No target markers may leak into the next turn, and an unrelated click does not move.
  await expect(page.locator(".target-marker")).toHaveCount(0);
  await cell(page, /^H8, empty/).click();
  await expect(page.locator(".record-entry")).toHaveCount(2);
});

test("supports keyboard selection, Moore movement, and Escape to cancel", async ({ page }) => {
  await cell(page, /^C2, Black cell/).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".target-marker")).toHaveCount(6);
  await expect(page.locator(".cell--selected")).toHaveCount(1);

  await page.keyboard.press("ArrowDown");
  await expect(cell(page, /^C3, empty, legal destination/)).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".record-entry")).toHaveCount(1);
  await expect(page.locator(".target-marker")).toHaveCount(0);

  // Walk down to White's home rows, select C13, then cancel with Escape.
  for (let step = 0; step < 10; step += 1) await page.keyboard.press("ArrowDown");
  await expect(cell(page, /^C13, White cell/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cell--selected")).toHaveCount(1);
  await expect(page.locator(".target-marker")).toHaveCount(7);
  await page.keyboard.press("Escape");
  await expect(page.locator(".cell--selected")).toHaveCount(0);
  await expect(page.locator(".target-marker")).toHaveCount(0);
  await expect(page.locator(".record-entry")).toHaveCount(1);
});

test("aligns every rank label with its row and flips the view without changing the game", async ({
  page,
}) => {
  const flip = page.getByRole("button", { name: "Flip board", exact: true });
  const leftRanks = page.locator(".board-ranks--left span");
  const topFiles = page.locator(".board-files").first().locator("span");
  const initialRanks = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15"];
  const initialFiles = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O"];

  await expect(flip).toHaveAttribute("aria-pressed", "false");
  expect(await leftRanks.allInnerTexts()).toEqual(initialRanks);
  expect(await topFiles.allInnerTexts()).toEqual(initialFiles);
  expect(await maxRankMisalignment(page)).toBeLessThan(1.5);

  await flip.click();
  await expect(flip).toHaveAttribute("aria-pressed", "true");
  expect(await leftRanks.allInnerTexts()).toEqual([...initialRanks].reverse());
  expect(await topFiles.allInnerTexts()).toEqual([...initialFiles].reverse());
  expect(await maxRankMisalignment(page)).toBeLessThan(1.5);
  await expect(page.locator(".board-field")).toHaveAttribute(
    "aria-label",
    /Shown rotated 180 degrees/,
  );

  // Arrows follow what the player sees. With row 15 at the top, visual "up"
  // from C2 is logical C3; visual "left" from C3 is logical D3.
  await cell(page, /^C2, Black cell/).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".target-marker")).toHaveCount(6);
  await page.keyboard.press("ArrowUp");
  await expect(cell(page, /^C3, empty, legal destination/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".record-entry")).toHaveCount(1);
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, /^D3, empty/)).toBeFocused();

  // Mouse play on the flipped view still addresses the true logical squares.
  await cell(page, /^C13, White cell, selectable/).click();
  await expect(page.locator(".target-marker")).toHaveCount(7);
  await cell(page, /^C12, empty, legal destination/).click();
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await acknowledgeBoth(page);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".record-entry")).toHaveCount(2);
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
  await expect(flip).toHaveAttribute("aria-pressed", "true");

  // Flipping back only changes the presentation.
  await flip.click();
  await expect(flip).toHaveAttribute("aria-pressed", "false");
  expect(await leftRanks.allInnerTexts()).toEqual(initialRanks);
  expect(await topFiles.allInnerTexts()).toEqual(initialFiles);
  expect(await maxRankMisalignment(page)).toBeLessThan(1.5);
  await expect(page.locator(".record-entry")).toHaveCount(2);
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
});

test("steps through earlier positions, scrubs the timeline, and replays a round", async ({
  page,
}) => {
  await expect(page.locator(".timeline")).toBeVisible();
  await expect(page.locator(".timeline__slider")).toBeDisabled();
  await expect(page.locator(".timeline__count")).toHaveText("Move 0 of 0");
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();
  await acknowledgeBoth(page);

  const timelineCount = page.locator(".timeline__count");
  const reviewBanner = page.locator(".review-banner");
  await expect(timelineCount).toHaveText("Move 2 of 2");

  // The record can show White's pre-Life board separately from the settled one.
  const whiteEntry = page.locator(".record-entry").nth(1);
  await whiteEntry.getByRole("button", { name: "View before Life" }).click();
  await expect(reviewBanner).toBeVisible();
  await expect(reviewBanner).toContainText("before the Life update");
  await expect(page.locator(".turnbar__title")).toHaveText("Before Life update");
  await expect(page.locator(".pop-row__count")).toHaveText(["16", "20", "0"]);
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".cell--own")).toHaveCount(0);
  await whiteEntry.getByRole("button", { name: "View after Life" }).click();
  await expect(reviewBanner).toHaveCount(0);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);

  await page.getByRole("button", { name: "Previous move" }).click();
  await expect(timelineCount).toHaveText("Move 1 of 2");
  await expect(reviewBanner).toContainText("Move 1 of 2");
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".turn-chip--review")).toContainText("Reviewing");
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".pop-row__count")).toHaveText(["16", "20", "0"]);
  await expect(page.locator(".record-entry--active")).toHaveCount(1);
  await expect(page.locator(".record-entry--active")).toContainText("C3");
  await expect(page.locator(".record-entry--future")).toHaveCount(1);
  await expect(page.locator(".cell--own")).toHaveCount(0);
  await expect(cell(page, /^C13, White cell/)).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator(".timeline__slider")).toHaveValue("1");

  await page.getByRole("button", { name: "First position" }).click();
  await expect(timelineCount).toHaveText("Move 0 of 2");
  await expect(page.locator(".latest-event__copy")).toContainText("Opening position");
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".record-entry--active")).toHaveCount(0);
  await expect(page.locator(".record-entry--future")).toHaveCount(2);
  await expect(page.locator(".board-field .piece-glyph--black")).toHaveCount(16);
  await expect(page.locator(".board-field .piece-glyph--white")).toHaveCount(20);
  await expect(page.getByRole("button", { name: "First position" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Previous move" })).toBeDisabled();

  const slider = page.locator(".timeline__slider");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(timelineCount).toHaveText("Move 1 of 2");
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");

  await page.getByRole("button", { name: "Next move" }).click();
  await expect(timelineCount).toHaveText("Move 2 of 2");
  await expect(reviewBanner).toHaveCount(0);
  await expect(page.locator(".record-entry--future")).toHaveCount(0);
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".cell--own").first()).toBeVisible();

  // Play from the opening to the live position.
  await page.getByRole("button", { name: "First position" }).click();
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(page.getByRole("button", { name: "Pause replay" })).toBeVisible();
  await expect(timelineCount).toHaveText("Move 2 of 2", { timeout: 5_000 });
  await expect(page.getByRole("button", { name: "Play replay" })).toBeVisible();
  await expect(reviewBanner).toHaveCount(0);

  // At the end, Play replay restarts from the opening; Pause stops cleanly.
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(timelineCount).toHaveText("Move 0 of 2");
  await page.getByRole("button", { name: "Pause replay" }).click();
  const pausedAt = await timelineCount.innerText();
  await page.waitForTimeout(750);
  await expect(timelineCount).toHaveText(pausedAt);
  await expect(reviewBanner).toBeVisible();
  await reviewBanner.getByRole("button", { name: "Return to latest" }).click();
  await expect(timelineCount).toHaveText("Move 2 of 2");
  await expect(reviewBanner).toHaveCount(0);
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);
});

test("imports an in-progress record, continues it, and rejects malformed files", async ({
  page,
}) => {
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download match record as JSON" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  if (!path) throw new Error("Downloaded in-progress record had no local path.");
  const pendingRecord = JSON.parse(await readFile(path, "utf8"));
  expect(pendingRecord.pendingLife).toEqual({ A: false, B: false });
  expect(pendingRecord.history[1].evolution).toBeNull();
  expect(pendingRecord.completedRounds).toBe(0);

  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(page.locator(".record-empty")).toBeVisible();
  await expect(page.locator(".timeline")).toBeVisible();
  await expect(page.locator(".timeline__slider")).toBeDisabled();
  await expect(page.locator(".timeline__count")).toHaveText("Move 0 of 0");

  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import match record (JSON)" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(path);
  await expect(page.locator(".record-notice--success")).toContainText(
    "match in progress at move 2",
  );
  await expect(page.locator(".record-entry")).toHaveCount(2);
  await expect(page.locator(".timeline__count")).toHaveText("Move 2 of 2");
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(lifeGate(page)).toBeVisible();
  await expect(page.locator(".pop-row__count")).toHaveText(["16", "20", "0"]);
  await expect(page.locator(".round-meter__head")).toContainText("0 / 511");
  await expect(page.locator(".review-banner")).toHaveCount(0);
  await expect(page.locator(".timeline__slider")).toHaveValue("2");

  await acknowledgeBoth(page);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");

  // Continue the imported match with any legal move.
  await page.locator(".cell--own").first().click();
  await expect(page.locator(".target-marker").first()).toBeVisible();
  await page.locator(".cell--target").first().click();
  await expect(page.locator(".record-entry")).toHaveCount(3);
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".timeline__count")).toHaveText("Move 3 of 3");

  // A wrong-format file and a non-JSON file are rejected without touching the match.
  await page.locator('input[type="file"]').setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"format":"nope"}'),
  });
  await expect(page.locator(".record-notice--error")).toContainText(
    "Unsupported record format",
  );
  await expect(page.locator(".record-notice--error")).toHaveAttribute("role", "alert");
  await expect(page.locator(".record-entry")).toHaveCount(3);
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");

  await page.locator('input[type="file"]').setInputFiles({
    name: "not-json.json",
    mimeType: "application/json",
    buffer: Buffer.from("not json"),
  });
  await expect(page.locator(".record-notice--error")).toContainText("not valid JSON");
  await expect(page.locator(".record-entry")).toHaveCount(3);
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
});

test("opens the accessible field guide and restores focus on close", async ({ page }) => {
  const guideButton = page.getByRole("button", { name: "Field guide" });
  await guideButton.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#rulebook-title")).toHaveText("How SelfishGenes works");
  await expect(dialog).toContainText("15 × 15 wooden board");
  await expect(dialog).toContainText("fewer than 2 live neighbours");
  await expect(dialog).toContainText("Three Black parents make a Black cell");
  await expect(dialog).toContainText("511-round draw");
  await expect(page.locator("#root")).toHaveAttribute("inert", "");

  await page.waitForTimeout(220);
  expect(await page.locator(".modal-backdrop").evaluate((element) => element.scrollTop)).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
    )
    .toBe(true);

  // Tab cycles within the modal and never escapes to the inert page.
  for (let step = 0; step < 16; step += 1) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
    ).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("#root")).not.toHaveAttribute("inert", "");
  await expect(guideButton).toBeFocused();
});

test("sets tempo before the match starts and keeps it through setup", async ({ page }) => {
  const tempo = page.locator(".tempo");
  await expect(tempo).toBeVisible();
  const blitz = tempo.getByRole("button", { name: "Blitz", exact: true });
  await expect(blitz).toHaveAttribute("aria-pressed", "false");
  await blitz.click();
  await expect(blitz).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await expect(blitz).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Black computer agent").selectOption("drift");
  await page.getByLabel("White computer agent").selectOption("drift");
  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(tempo).toBeVisible();
  await expect(tempo.getByRole("button", { name: "Blitz", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });
  await expect(tempo).toBeVisible();
});

test("acknowledges a Human vs Human Life update with Space", async ({ page }) => {
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(lifeGate(page)).toContainText(
    "Press Space to acknowledge for both players.",
  );

  await page.keyboard.press("Space");

  await expectLifeGateIdle(page);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
  await expect(page.locator(".pop-row__count")).toHaveText(["15", "17", "0"]);
  await expect(page.locator(".record-life")).toContainText("+17 born");
});

test("plays Human vs Computer from both colours and applies setup on start", async ({ page }) => {
  await page.getByRole("button", { name: "Human vs Computer" }).click();
  await expect(page.locator(".setup-dirty")).toContainText("New settings apply");
  await page.getByLabel("Computer opponent").selectOption("drift");
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".record-entry")).toHaveCount(0);

  // Human as Black: make a move, then let Drift answer.
  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(page.locator(".setup-dirty")).toHaveCount(0);
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await expect(page.locator(".record-entry")).toHaveCount(1);
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".turn-chip--thinking")).toBeVisible();
  await expect(page.locator(".record-entry")).toHaveCount(2, { timeout: 6_000 });
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(lifeGate(page)).toBeVisible();
  await expect(
    lifeGate(page).getByRole("button", { name: "White acknowledges Life update" }),
  ).toBeDisabled();
  await expect(lifeGate(page)).toContainText(
    "Press Space to acknowledge for the human player.",
  );
  await page.keyboard.press("Space");
  await expectLifeGateIdle(page);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".turn-chip--human")).toContainText("Your move");
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
  await expect(page.locator(".record-entry").nth(1)).toContainText("Drift");
  await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);

  // Human as White: Black (Drift) must move on its own before the human can act.
  await page.locator(".segmented--side button").nth(1).click();
  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(page.locator(".record-entry")).toHaveCount(1, { timeout: 6_000 });
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".turn-chip--human")).toBeVisible();
  await expect(page.locator(".turn-hint")).toContainText("Your move");
  await expect(page.locator(".record-entry").first()).toContainText("Drift");
  await page.waitForTimeout(700);
  await expect(page.locator(".record-entry")).toHaveCount(1);

  // A human move is accepted, followed by the computer's reply and Life update.
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();
  await expect(page.locator(".record-entry")).toHaveCount(2, { timeout: 6_000 });
  await expect(page.locator(".turnbar__title")).toHaveText("Life update pending");
  await expect(lifeGate(page)).toBeVisible();
  await lifeGate(page)
    .getByRole("button", { name: "White acknowledges Life update" })
    .click();
  await expectLifeGateIdle(page);
  await expect(page.locator(".record-entry")).toHaveCount(3, { timeout: 6_000 });
  await expect(page.locator(".round-meter__head")).toContainText("1 / 511");
  await expect(page.locator(".turn-chip--human")).toBeVisible();
});

test("runs a Computer vs Computer match with pause, step, outcome, export and rematch", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await page.getByLabel("Black computer agent").selectOption("sage");
  await page.getByLabel("White computer agent").selectOption("drift");
  await page.getByRole("button", { name: "Start new match" }).click();

  await expect(page.locator(".record-entry").first()).toBeVisible({ timeout: 6_000 });
  await page.getByRole("button", { name: "Blitz", exact: true }).click();
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });

  const pausedCount = await page.locator(".record-entry").count();
  await page.waitForTimeout(650);
  await expect(page.locator(".record-entry")).toHaveCount(pausedCount);

  // Pause can land inside the acknowledgement phase. A Step then finishes
  // Life; a second Step advances the next computer move.
  const pausedLifePending = (await page.locator(".life-gate.is-pending").count()) > 0;
  await page.getByRole("button", { name: "Step", exact: true }).click();
  if (pausedLifePending) {
    await expect(page.locator(".life-gate.is-pending")).toHaveCount(0, { timeout: 5_000 });
    await expect(page.locator(".record-entry")).toHaveCount(pausedCount);
    await expect(page.locator(".turn-chip--paused")).toBeVisible();
    await page.getByRole("button", { name: "Step", exact: true }).click();
  }
  await expect(page.locator(".record-entry")).toHaveCount(pausedCount + 1, { timeout: 5_000 });
  await expect(page.locator(".turn-chip--paused")).toBeVisible();
  await page.waitForTimeout(450);
  await expect(page.locator(".record-entry")).toHaveCount(pausedCount + 1);

  await page.getByRole("button", { name: "Resume" }).click();
  const outcome = page.getByRole("dialog");
  await expect(outcome).toBeVisible({ timeout: 40_000 });
  await expect(page.locator("#outcome-title")).toHaveText(/prevails\.|vanish\.|draw\./i);
  await expect(page.locator(".outcome__stats dd")).toHaveCount(4);
  await expect(page.locator(".outcome__cast")).toContainText("Starter");
  await expect(page.locator(".outcome__cast")).toContainText("Drift");
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
  ).toBe(true);
  expect(await page.locator("#root").getAttribute("inert")).toBe("");

  await page.getByRole("button", { name: "Review board" }).click();
  await expect(outcome).toHaveCount(0);
  await expect(page.locator("#root")).not.toHaveAttribute("inert", "");
  await expect(page.locator(".result-reopen")).toBeVisible();
  await expect(page.locator(".turn-chip--complete")).toBeVisible();
  const finalCount = await page.locator(".record-entry").count();
  expect(finalCount).toBeGreaterThan(3);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download match record as JSON" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^selfishgenes-[0-9a-f]{8}-r\d+\.json$/);
  const path = await download.path();
  if (!path) throw new Error("Downloaded match record had no local path.");
  const record = JSON.parse(await readFile(path, "utf8"));
  expect(record.format).toBe("selfishgenes-record-v1");
  expect(record.engine).toBe("selfishgenes-engine-v1");
  expect(record.result.winner).toMatch(/^(A|B|draw)$/);
  expect(record.history).toHaveLength(finalCount);
  expect(record.finalBoard).toMatch(/^[0-3]{225}$/);
  expect(record.completedRounds).toBeGreaterThanOrEqual(1);
  expect(record.config.mode).toBe("cvc");
  expect(record.config.blackAgent).toBe("sage");
  expect(record.config.whiteAgent).toBe("drift");
  expect(record.config.tempo).toBe("blitz");

  // Importing the finished record opens it as an archive at move 0, without
  // auto-opening the result dialog over the replay.
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.locator(".record-notice--success")).toContainText("finished match");
  await expect(page.locator(".timeline__count")).toHaveText(`Move 0 of ${finalCount}`);
  await expect(page.locator(".review-banner")).toBeVisible();
  await expect(page.locator(".turn-chip--review")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".board-field .piece-glyph--black")).toHaveCount(16);
  await expect(page.locator(".board-field .piece-glyph--white")).toHaveCount(20);
  await expect(page.locator(".cell--own")).toHaveCount(0);
  await expect(page.locator(".record-entry--future")).toHaveCount(finalCount);
  await expect(page.locator(".result-reopen")).toBeVisible();

  await page.getByRole("button", { name: "Next move" }).click();
  await expect(page.locator(".timeline__count")).toHaveText(`Move 1 of ${finalCount}`);
  await expect(page.locator(".review-banner")).toContainText(`Move 1 of ${finalCount}`);
  await expect(page.locator(".record-entry--active")).toHaveCount(1);

  await page.getByRole("button", { name: "Latest position" }).click();
  await expect(page.locator(".timeline__count")).toHaveText(`Move ${finalCount} of ${finalCount}`);
  await expect(page.locator(".review-banner")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".turn-chip--complete")).toBeVisible();
  await expect(page.locator(".record-entry--future")).toHaveCount(0);
  await expect(page.locator(".pop-row__count")).toHaveText([
    String(record.populations.black),
    String(record.populations.white),
    String(record.populations.cancer),
  ]);

  await page.locator(".result-reopen").click();
  await expect(outcome).toBeVisible();
  await page.getByRole("button", { name: "Play again" }).click();
  await expect(outcome).toHaveCount(0);
  // The imported configuration uses Blitz, so let the fresh match start and
  // pause it promptly rather than racing its first scheduled computer move.
  await expect(page.locator(".record-entry").first()).toBeVisible({ timeout: 6_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });
  const resetCount = await page.locator(".record-entry").count();
  expect(resetCount).toBeLessThan(finalCount);
  await expect(page.locator(".timeline__count")).toHaveText(`Move ${resetCount} of ${resetCount}`);
  await expect(page.locator(".turnbar__title")).toHaveText(/to move|Life update pending/);
  const resetTitle = await page.locator(".turnbar__title").innerText();
  const resetRound =
    resetTitle === "Life update pending"
      ? Math.floor((resetCount - 1) / 2)
      : Math.floor(resetCount / 2);
  await expect(page.locator(".round-meter__head")).toContainText(
    `${resetRound} / 511`,
  );
});

test("pauses live Computer vs Computer play for history review and resumes on return", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await page.getByLabel("Black computer agent").selectOption("sage");
  await page.getByLabel("White computer agent").selectOption("drift");
  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(page.locator(".record-entry").first()).toBeVisible({ timeout: 6_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });
  const frozenCount = await page.locator(".record-entry").count();
  expect(frozenCount).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Previous move" }).click();
  const banner = page.locator(".review-banner");
  await expect(banner).toBeVisible();
  await expect(page.locator(".turn-chip--review")).toBeVisible();
  await expect(page.locator(".playback")).toHaveCount(0);
  const frozenTimeline = await page.locator(".timeline__count").innerText();
  await page.waitForTimeout(900);
  await expect(page.locator(".record-entry")).toHaveCount(frozenCount);
  await expect(page.locator(".timeline__count")).toHaveText(frozenTimeline);

  await banner.getByRole("button", { name: "Return to latest" }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.locator(".playback")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect
    .poll(async () => page.locator(".record-entry").count(), { timeout: 8_000 })
    .toBeGreaterThan(frozenCount);
});

test("fits a phone viewport without horizontal overflow and stays playable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator(".board-field .cell")).toHaveCount(225);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await cell(page, /^C2, Black cell, selectable/).click();
  await expect(page.locator(".target-marker")).toHaveCount(6);
  await cell(page, /^C3, empty, legal destination/).click();
  await expect(page.locator(".record-entry")).toHaveCount(1);
  await expect(page.locator(".turnbar__title")).toHaveText("White to move");
  await expect(page.locator(".timeline")).toBeVisible();
  await page.getByRole("button", { name: "Previous move" }).click();
  await expect(page.locator(".review-banner")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.locator(".review-banner").getByRole("button", { name: "Return to latest" }).click();
  await expect(page.locator(".review-banner")).toHaveCount(0);

  await page.getByRole("button", { name: "Field guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForTimeout(200);
  expect(await page.locator(".modal-backdrop").evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page.locator("#rulebook-title")).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("leaves the live match alone while editing a draft, and hands the guide over to the result", async ({
  page,
}) => {
  // A draft change is not applied until "Start new match"; a pending selection survives.
  await cell(page, /^C2, Black cell, selectable/).click();
  await page.getByRole("button", { name: "Human vs Computer" }).click();
  await expect(page.locator(".setup-dirty")).toBeVisible();
  await expect(page.locator(".cell--selected")).toHaveCount(1);
  await expect(page.locator(".turnbar__title")).toHaveText("Black to move");
  await expect(page.locator(".record-entry")).toHaveCount(0);
  await page.locator(".cell--selected").click();

  // Let a fast CvC match finish while its field guide is open. The guide must be
  // replaced by exactly one result dialog, with focus and inert state intact.
  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await page.getByLabel("Black computer agent").selectOption("sage");
  await page.getByLabel("White computer agent").selectOption("drift");
  await page.getByRole("button", { name: "Start new match" }).click();
  await expect(page.locator(".record-entry").first()).toBeVisible({ timeout: 6_000 });
  await page.getByRole("button", { name: "Blitz", exact: true }).click();
  await page.getByRole("button", { name: "Field guide" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#rulebook-title")).toBeVisible();

  await expect(page.locator("#outcome-title")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.locator("#rulebook-title")).toHaveCount(0);
  await expect(page.locator("#root")).toHaveAttribute("inert", "");
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
  ).toBe(true);

  await page.getByRole("button", { name: "Review board" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#root")).not.toHaveAttribute("inert", "");
});

test("loads the trained Lineage level and plays a neural MCTS move", async ({ page }) => {
  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await expect(page.getByLabel("Black computer agent").locator("option")).toHaveText([
    "Drift — Piece of cake",
    "Starter — Easy",
    "Sage — Fine",
    "Oracle — Hard",
    "Lineage — Trained",
  ]);
  await expect(
    page.getByLabel("Black computer agent").locator('option[value="lineage"]'),
  ).toHaveText("Lineage — Trained");
  await page.getByLabel("Black computer agent").selectOption("lineage");
  await page.getByLabel("White computer agent").selectOption("drift");

  const modelResponse = page.waitForResponse((response) =>
    response.url().includes("/models/lineage.onnx"),
  );
  await page.getByRole("button", { name: "Start new match" }).click();
  expect((await modelResponse).status()).toBe(200);

  const firstRecord = page.locator(".record-entry").first();
  await expect(firstRecord).toContainText("Lineage", { timeout: 30_000 });
  await expect(firstRecord).toContainText(/\b[A-O]\d+\b/);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });
});

test("plays a move with the new six-ply Oracle — Hard level", async ({ page }) => {
  await page.getByRole("button", { name: "Computer vs Computer" }).click();
  await page.getByLabel("Black computer agent").selectOption("oracle-hard");
  await page.getByLabel("White computer agent").selectOption("drift");
  await page.getByRole("button", { name: "Start new match" }).click();

  const firstRecord = page.locator(".record-entry").first();
  await expect(firstRecord).toContainText("Oracle", { timeout: 30_000 });
  await expect(firstRecord).toContainText(/\b[A-O]\d+\b/);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.locator(".turn-chip--paused")).toBeVisible({ timeout: 5_000 });
});

test("switches all six languages, keeps the layout, and remembers the choice", async ({
  page,
}) => {
  const picker = page.locator(".language-picker select");
  await expect(picker.locator("option")).toHaveText([
    "English",
    "简体中文",
    "繁體中文",
    "Français",
    "Español",
    "Latina",
  ]);
  const languages = [
    ["en", "en", "A game of cellular survival"],
    ["zh-CN", "zh-CN", "一场细胞生存的游戏"],
    ["zh-TW", "zh-TW", "一場細胞生存的遊戲"],
    ["fr", "fr", "Un jeu de survie cellulaire"],
    ["es", "es", "Un juego de supervivencia celular"],
    ["la", "la", "Ludus vitae cellularum"],
  ] as const;
  for (const [language, htmlLang, tagline] of languages) {
    await picker.selectOption(language);
    await expect(page.locator("html")).toHaveAttribute("lang", htmlLang);
    await expect(page.locator(".brand__tag")).toHaveText(tagline);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  }

  await picker.selectOption("zh-CN");
  await page.getByRole("button", { name: "电脑对电脑" }).click();
  await expect(page.getByLabel("黑方电脑棋手").locator("option")).toHaveText([
    "Drift — 小菜一碟",
    "Starter — 简单",
    "Sage — 精良",
    "Oracle — 困难",
    "Lineage — 已训练",
  ]);

  await picker.selectOption("la");
  await page.getByRole("button", { name: "Liber regularum" }).click();
  await expect(page.locator("#rulebook-title")).toHaveText("Quomodo SelfishGenes luditur");
  await expect(page.getByRole("dialog")).toContainText("Cellula viva");
  await page.keyboard.press("Escape");

  await picker.selectOption("zh-TW");
  await page.reload();
  await expect(page.locator(".language-picker select")).toHaveValue("zh-TW");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await expect(page.locator(".brand__tag")).toHaveText("一場細胞生存的遊戲");
});

test("keeps the Life acknowledgement block the same size as prompts and languages change", async ({
  page,
}) => {
  const languages = ["en", "zh-CN", "zh-TW", "fr", "es", "la"] as const;
  const picker = page.locator(".language-picker select");
  const gate = page.locator(".live-panel .life-gate");
  const fixedHeightForViewport = async () => {
    const heights: number[] = [];
    for (const language of languages) {
      await picker.selectOption(language);
      const box = await gate.boundingBox();
      if (!box) throw new Error("The Life acknowledgement block is not visible.");
      heights.push(box.height);
      expect(await gate.evaluate((element) => element.scrollHeight <= element.clientHeight)).toBe(
        true,
      );
    }
    const fixedHeight = heights[0];
    for (const height of heights) expect(height).toBeCloseTo(fixedHeight ?? 0, 1);
    return fixedHeight;
  };

  const desktopIdleHeight = await fixedHeightForViewport();
  await picker.selectOption("en");
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();
  await expect(gate).toHaveClass(/is-pending/);
  const desktopPendingHeight = await fixedHeightForViewport();
  expect(desktopPendingHeight).toBeCloseTo(desktopIdleHeight ?? 0, 1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const phoneIdleHeight = await fixedHeightForViewport();
  await picker.selectOption("en");
  await cell(page, /^C2, Black cell, selectable/).click();
  await cell(page, /^C3, empty, legal destination/).click();
  await cell(page, /^C13, White cell, selectable/).click();
  await cell(page, /^C12, empty, legal destination/).click();
  await expect(gate).toHaveClass(/is-pending/);
  const phonePendingHeight = await fixedHeightForViewport();
  expect(phonePendingHeight).toBeCloseTo(phoneIdleHeight ?? 0, 1);
  expect(phoneIdleHeight).toBeGreaterThan(desktopIdleHeight ?? 0);
});

test("keeps the board and surrounding panels anchored through a round in every language", async ({
  page,
}) => {
  const languages = ["en", "zh-CN", "zh-TW", "fr", "es", "la"] as const;
  const picker = page.locator(".language-picker select");
  const stableSelectors = [
    ".turnbar",
    ".turn-chip",
    ".board-frame",
    ".arena-footer",
    ".latest-event",
    ".turn-hint",
    ".sidebar",
    ".live-panel",
    ".life-gate",
    ".record-panel",
    ".site-footer",
  ];
  const readGeometry = async () =>
    page.evaluate((selectors) => {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      return Object.fromEntries(
        selectors.map((selector) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error(`Missing layout probe: ${selector}`);
          const rect = element.getBoundingClientRect();
          return [
            selector,
            {
              top: Math.round((rect.top + scrollY) * 10) / 10,
              left: Math.round((rect.left + scrollX) * 10) / 10,
              width: Math.round(rect.width * 10) / 10,
              height: Math.round(rect.height * 10) / 10,
            },
          ];
        }),
      );
    }, stableSelectors);

  const playRound = async (language: (typeof languages)[number]) => {
    await picker.selectOption(language);
    await page.reload();
    await expect(picker).toHaveValue(language);
    const initial = await readGeometry();
    const boardCell = (square: string) =>
      page.locator(`.board-field .cell[aria-label^="${square},"]`);
    await boardCell("C2").click();
    await boardCell("C3").click();
    await boardCell("C13").click();
    await boardCell("C12").click();
    await expect(page.locator(".life-gate")).toHaveClass(/is-pending/);
    expect(await readGeometry()).toEqual(initial);
    await page.locator(".life-ack--black").click();
    await expect(page.locator(".life-ack--black")).toBeDisabled();
    expect(await readGeometry()).toEqual(initial);
    await page.locator(".life-ack--white").click();
    await expect(page.locator(".life-gate")).toHaveClass(/is-idle/);
    expect(await readGeometry()).toEqual(initial);
  };

  for (const language of languages) await playRound(language);
  await page.setViewportSize({ width: 390, height: 844 });
  await playRound("es");
});

test("shows the correct computer-player description for every agent", async ({ page }) => {
  await page.getByRole("button", { name: "Human vs Computer" }).click();
  const opponent = page.getByLabel("Computer opponent");
  const blurbs = [
    ["drift", "Drift", "Picks a random legal move."],
    ["sage", "Starter", "Two-ply minimax. Material, mobility, and cancer exposure."],
    ["oracle", "Sage", "Four-ply alpha-beta search. Assumes the opponent finds their best answer."],
    [
      "oracle-hard",
      "Oracle",
      "Six-ply iterative-deepening search. Looks a full round further than Sage.",
    ],
    [
      "lineage",
      "Lineage",
      "AlphaZero-style policy/value network with PUCT Monte Carlo tree search.",
    ],
  ] as const;
  for (const [id, name, blurb] of blurbs) {
    await opponent.selectOption(id);
    await expect(page.locator(".agent-note")).toContainText(name);
    await expect(page.locator(".agent-note")).toContainText(blurb);
  }

  await page.getByRole("button", { name: "Field guide", exact: true }).click();
  const rows = page.locator(".agent-rules li");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText("Drift samples uniformly from the legal moves");
  await expect(rows.nth(1)).toContainText("Starter applies every legal move");
  await expect(rows.nth(2)).toContainText("Sage ranks every legal move");
  await expect(rows.nth(3)).toContainText("Oracle deepens its alpha-beta search");
  await expect(rows.nth(4)).toContainText("Lineage is the trained neural agent");
  await expect(page.locator(".agent-rules")).not.toContainText(
    /agent\.(?:drift|starter|sage|oracle|lineage)\.how/,
  );

  await page.keyboard.press("Escape");
  await page.locator(".language-picker select").selectOption("es");
  await page.getByRole("button", { name: "Guía de juego", exact: true }).click();
  await expect(rows.nth(0)).toContainText("Drift elige uniformemente");
  await expect(rows.nth(1)).toContainText("Starter prueba cada jugada legal");
  await expect(rows.nth(2)).toContainText("Sage ordena cada jugada legal");
  await expect(rows.nth(3)).toContainText("Oracle profundiza su búsqueda");
  await expect(rows.nth(4)).toContainText("Lineage es el agente neuronal entrenado");
});
