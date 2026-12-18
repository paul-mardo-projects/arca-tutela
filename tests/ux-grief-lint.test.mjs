import test from "node:test";
import assert from "node:assert/strict";
import { buildCrisisTimeline } from "../server/domain/deadlines.mjs";
import { checkFreshness, lintGriefCopy, MAX_WORDS_PER_SENTENCE } from "../server/domain/ux-lint.mjs";

test("UX grief lint enforces <= 15 words per sentence and rejects typographic dashes", () => {
  assert.equal(MAX_WORDS_PER_SENTENCE, 15);
  assert.equal(lintGriefCopy("Zrób zdjęcie karty zgonu. Zabezpiecz własny rachunek.").ok, true);
  assert.equal(lintGriefCopy("To zdanie zawiera niedozwolony znak — pauzę.").ok, false);
  assert.equal(lintGriefCopy("To zdanie zawiera niedozwoloną półpauzę – tutaj.").ok, false);

  const longSentence = Array.from({ length: 16 }, (_, i) => `slowo${i}`).join(" ") + ".";
  assert.equal(lintGriefCopy(longSentence).ok, false);
});

test("All crisis scenarios pass grief readability lint, AFU check, and freshness validation", () => {
  for (const scenario of ["smierc", "spiaczka", "jednoczesna_smierc", "zaginiecie", "utrata_pamieci"]) {
    const timeline = buildCrisisTimeline({
      scenario,
      eventDate: "2026-12-17",
      hasJdg: true,
      hasMinors: true,
      hasForeignBroker: true,
    });

    const crisisTexts = [
      ...timeline.horizons.flatMap((h) => [h.title, ...h.actions]),
      ...timeline.notNeededToday,
      ...timeline.assetDiscoveryProtocol,
      ...Object.values(timeline.glossary),
    ];

    const lint = lintGriefCopy(crisisTexts);
    assert.equal(lint.ok, true, `Scenario "${scenario}" failed grief lint: ${lint.errors.join("; ")}`);

    const joined = crisisTexts.join(" ");
    assert.equal(joined.includes("AFU"), true, `Scenario "${scenario}" must include AFU phone rule`);
    assert.equal(joined.includes("ładowar"), true, `Scenario "${scenario}" must mention keeping phone on charger`);
    assert.equal(/170\s?301/.test(joined), false, `Scenario "${scenario}" must not hardcode monthly GUS limit`);

    const fresh = checkFreshness(timeline.horizons, new Date("2026-12-17T12:00:00Z"));
    assert.equal(fresh.every((item) => item.stale === false), true);
  }

  const staleCheck = checkFreshness(
    [{ title: "Stary wpis", stanNaDzien: "2024-01-01" }, { title: "Brak daty" }],
    new Date("2026-12-17T12:00:00Z"),
  );
  assert.equal(staleCheck[0].stale, true);
  assert.equal(staleCheck[1].stale, true);
});
