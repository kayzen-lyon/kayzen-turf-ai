import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calibrateField, refreshEdges } from "../src/lib/probability";

describe("course sans cotes publiées", () => {
  it("les probabilités sont celles de l'IA, pas un quasi-uniforme", () => {
    const fundamental = [30, 26, 14, 10, 8, 5, 3, 2, 1, 1];
    const horses = fundamental.map((p, i) => ({ number: i + 1, odds: 0, kzScore: 50, fundamentalProbability: p }) as never);
    const out = calibrateField(horses);
    assert.ok(Math.abs(out[0].winProbability - 30) < 0.2, String(out[0].winProbability));
    assert.ok(Math.abs(out[9].winProbability - 1) < 0.2, String(out[9].winProbability));
  });
});

describe("peloton d'un seul partant", () => {
  it("réécrit cote juste et espérance au lieu de garder les valeurs brutes de l'import", () => {
    const horse = { number: 1, odds: 1.5, kzScore: 50, fairOdds: 42, marketEdge: 300, valueIndex: 300 } as never;
    const [out] = calibrateField([horse], { minutesToStart: 10 });
    assert.equal(out.fairOdds, 1.01);
    assert.equal(out.winProbability, 100);
    assert.ok(out.valueIndex < 300, String(out.valueIndex));
    assert.equal(out.marketEdge, out.valueIndex);
  });
});

describe("espérance relue au délai courant", () => {
  it("suit les minutes restantes sans toucher aux probabilités", () => {
    const horses = [10, 4, 3].map((odds, i) => ({ number: i + 1, odds, kzScore: 50, fundamentalProbability: [20, 45, 35][i] }) as never);
    const loin = calibrateField(horses, { minutesToStart: 120 });
    const relu = refreshEdges(loin, 5);
    const pres = calibrateField(horses, { minutesToStart: 5 });
    assert.equal(relu[0].winProbability, loin[0].winProbability);
    assert.ok(Math.abs(relu[0].valueIndex - pres[0].valueIndex) <= 0.5, `${relu[0].valueIndex} vs ${pres[0].valueIndex}`);
  });
  it("laisse intact un partant sans cote", () => {
    const horse = { odds: 0, winProbability: 10, marketEdge: 3, valueIndex: 3 };
    assert.equal(refreshEdges([horse], 5)[0], horse);
  });
});
