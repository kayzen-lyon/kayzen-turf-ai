import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aiMarketGap, valueEdge } from "../src/lib/value-signal";

describe("écart IA / marché", () => {
  it("vaut null quand l'avis de l'IA est absent, au lieu de compter 0 %", () => {
    assert.equal(aiMarketGap({ odds: 5, fundamentalProbability: null, marketProbability: 20 }), null);
  });
  it("se calcule quand les deux probabilités existent", () => {
    assert.equal(aiMarketGap({ odds: 5, fundamentalProbability: 25, marketProbability: 20 }), 5);
  });
});

describe("libellé Value", () => {
  it("refusé loin du départ, même avec une forte espérance", () => {
    assert.equal(valueEdge({ odds: 20, winProbability: 30 }, 240), null);
  });
  it("refusé sans cote publiée", () => {
    assert.equal(valueEdge({ odds: 0, winProbability: 30 }, 10), null);
  });
});
