import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cronAuthorized, planCronRefresh } from "../src/lib/live/cron-plan";

describe("planCronRefresh", () => {
  it("relit toutes les courses proches, les plus imminentes d'abord", () => {
    const plan = planCronRefresh([
      { id: "b", minutesToStart: 90, refreshedMinutesAgo: 5 },
      { id: "a", minutesToStart: 10, refreshedMinutesAgo: 1 },
    ]);
    assert.deepEqual(plan.map((c) => c.id), ["a", "b"]);
  });

  it("donne la cote du matin aux courses lointaines jamais relues", () => {
    const plan = planCronRefresh([
      { id: "loin-jamais", minutesToStart: 400, refreshedMinutesAgo: null },
      { id: "loin-frais", minutesToStart: 400, refreshedMinutesAgo: 30 },
      { id: "loin-ancien", minutesToStart: 500, refreshedMinutesAgo: 200 },
    ]);
    assert.deepEqual(plan.map((c) => c.id), ["loin-jamais", "loin-ancien"]);
  });

  it("ignore les courses parties depuis plus de deux minutes", () => {
    const plan = planCronRefresh([
      { id: "partie", minutesToStart: -10, refreshedMinutesAgo: null },
      { id: "au-depart", minutesToStart: -1, refreshedMinutesAgo: 3 },
    ]);
    assert.deepEqual(plan.map((c) => c.id), ["au-depart"]);
  });

  it("plafonne le nombre de courses par passage", () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ id: `c${i}`, minutesToStart: i, refreshedMinutesAgo: null }));
    assert.equal(planCronRefresh(many).length, 60);
  });
});

describe("cronAuthorized", () => {
  const secret = "un-secret-de-test-assez-long";
  it("accepte le bon jeton", () => assert.equal(cronAuthorized(`Bearer ${secret}`, secret), true));
  it("refuse un jeton faux ou absent", () => {
    assert.equal(cronAuthorized(`Bearer ${secret}x`, secret), false);
    assert.equal(cronAuthorized(null, secret), false);
  });
  it("refuse tout quand le secret est absent ou trop court", () => {
    assert.equal(cronAuthorized("Bearer ", undefined), false);
    assert.equal(cronAuthorized("Bearer court", "court"), false);
  });
});
