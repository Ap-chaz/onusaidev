import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { buildCitationGraph } from "../src/services/citation-graph-builder.js";
import { computeUnitMastery } from "../src/utils/mastery.js";
import { scheduleSm2 } from "../src/utils/sm2.js";
import { createStudyService, NEW_CARDS_PER_UNIT_PER_DAY } from "../src/services/study.service.js";
import { createFakeStudyRepo } from "./helpers/fake-study-repo.js";

const NOW = new Date("2026-12-15T09:00:00Z");
const DAY = 86_400_000;

describe("SM-2 scheduling", () => {
  it("grows intervals ~1d, 6d, then by ease factor", () => {
    let c = { repetitions: 0, intervalDays: 0, easeFactor: 2.5, lapses: 0 };
    const days = [];
    for (let i = 0; i < 4; i += 1) {
      c = scheduleSm2(c, "good", NOW);
      days.push(c.intervalDays);
    }
    expect(days.slice(0, 2)).toEqual([1, 6]);
    expect(days[2]).toBeGreaterThanOrEqual(14);
    expect(days[3]).toBeGreaterThan(days[2]);
  });
  it("lapses reset repetitions, lower ease and retry in 10 minutes", () => {
    const c = scheduleSm2(
      { repetitions: 5, intervalDays: 40, easeFactor: 2.5, lapses: 0 },
      "again",
      NOW,
    );
    expect(c.repetitions).toBe(0);
    expect(c.lapses).toBe(1);
    expect(c.easeFactor).toBeLessThan(2.5);
    expect(c.dueAt.getTime() - NOW.getTime()).toBe(10 * 60_000);
  });
  it("never drops ease below 1.3 and easy beats good", () => {
    let c = { repetitions: 3, intervalDays: 10, easeFactor: 1.35, lapses: 0 };
    c = scheduleSm2(c, "hard", NOW);
    expect(c.easeFactor).toBeGreaterThanOrEqual(1.3);
    const base = { repetitions: 3, intervalDays: 10, easeFactor: 2.5, lapses: 0 };
    expect(scheduleSm2(base, "easy", NOW).intervalDays).toBeGreaterThan(
      scheduleSm2(base, "good", NOW).intervalDays,
    );
  });
});

describe("honest mastery", () => {
  it("is not_started with no activity (no invented 50%)", () => {
    const m = computeUnitMastery({
      attempts: [],
      cards: [{}, {}],
      briefsTotal: 10,
      briefsStudied: 0,
    });
    expect(m).toMatchObject({ status: "not_started", mastery: 0, weak: false });
  });
  it("two correct answers cannot reach a high score", () => {
    const m = computeUnitMastery({
      attempts: [{ correct: true }, { correct: true }],
      cards: [],
      briefsTotal: 10,
      briefsStudied: 0,
    });
    expect(m.mastery).toBeLessThan(20);
    expect(m.weak).toBe(false);
  });
  it("flags weak only with real evidence", () => {
    const attempts = Array.from({ length: 6 }, (_, i) => ({ correct: i < 2 }));
    expect(computeUnitMastery({ attempts, cards: [], briefsTotal: 5, briefsStudied: 0 }).weak).toBe(
      true,
    );
    expect(
      computeUnitMastery({
        attempts: attempts.slice(0, 3),
        cards: [],
        briefsTotal: 5,
        briefsStudied: 0,
      }).weak,
    ).toBe(false);
  });
});

const corpusJson = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);
const seed = {
  studyUnits: corpusJson.units,
  legalSources: corpusJson.sources,
  caseBriefs: corpusJson.briefs,
  graphNodes: corpusJson.graphNodes,
  graphEdges: corpusJson.graphEdges,
  studyTopics: corpusJson.topics,
  quizQuestions: corpusJson.quizQuestions,
};

function setup() {
  const repo = createFakeStudyRepo({ users: [], seed });
  let t = NOW.getTime();
  const service = createStudyService({ repos: { study: repo }, now: () => new Date(t) });
  return { repo, service, advance: (ms) => (t += ms) };
}

describe("flashcard deck", () => {
  it("limits new cards per unit per day and syncs live corpus additions", async () => {
    const { service, repo } = setup();
    const cards = await service.getFlashcards("u1");
    const visible = cards.filter((c) => !c.queued);
    const perUnit = new Map();
    for (const c of visible) perUnit.set(c.unitId, (perUnit.get(c.unitId) ?? 0) + 1);
    for (const n of perUnit.values()) expect(n).toBeLessThanOrEqual(NEW_CARDS_PER_UNIT_PER_DAY);
    expect(cards.some((c) => c.queued)).toBe(true);

    const [src] = await repo.listSources();
    const edited = { ...src, ratio: "A brand new ratio text" };
    const orig = repo.listSources;
    repo.listSources = async (...a) => [edited, ...(await orig.apply(repo, a)).slice(1)];
    const { service: s2 } = {
      service: createStudyService({
        repos: { study: repo },
        now: () => new Date(NOW.getTime() + 10 * 60_000),
      }),
    };
    const again = await s2.getFlashcards("u1");
    expect(again.find((c) => c.id === `card-${src.id}`).back.ratio).toBe("A brand new ratio text");
  });

  it("rating preserves progress across syncs and 'from answer' no longer returns 0 for queued cards", async () => {
    const { service, advance } = setup();
    const cards = await service.getFlashcards("u1");
    const first = cards.find((c) => !c.queued);
    const rated = await service.rateFlashcard("u1", first.id, "good");
    expect(rated.intervalDays).toBe(1);
    advance(DAY * 2);
    const after = (await service.getFlashcards("u1")).find((c) => c.id === first.id);
    expect(after.repetitions).toBe(1);

    const queued = cards.find((c) => c.queued);
    const r = await service.createFlashcardsFromAnswer("u1", {
      messageId: "m",
      sourceIds: [queued.sourceId],
    });
    expect(r.created).toBe(1);
    const again = await service.createFlashcardsFromAnswer("u1", {
      messageId: "m",
      sourceIds: [queued.sourceId],
    });
    expect(again.created).toBe(0);
    const now = (await service.getFlashcards("u1")).find((c) => c.id === queued.id);
    expect(now.queued).toBe(false);
  });

  it("progress shows not_started units and counts only visible due cards", async () => {
    const { service } = setup();
    const p = await service.getProgress("u1");
    expect(p.units.every((u) => u.status === "not_started" && u.mastery === 0)).toBe(true);
    const deck = await service.getFlashcards("u1");
    expect(p.dueFlashcards).toBe(deck.filter((c) => !c.queued).length);
  });
});

describe("seed content", () => {
  const corpus = JSON.parse(
    fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
  );
  it("every unit has quiz questions backed by real sources", () => {
    const sourceIds = new Set(corpus.sources.map((s) => s.id));
    for (const u of corpus.units) {
      expect(corpus.quizQuestions.filter((q) => q.unitId === u.id).length, u.id).toBeGreaterThan(0);
    }
    for (const q of corpus.quizQuestions) {
      expect(sourceIds.has(q.sourceId), q.id).toBe(true);
      if (q.type === "mcq")
        expect(
          q.options.some((o) => o.id === q.key.correct),
          q.id,
        ).toBe(true);
    }
  });
  it("Muruatetu is narrowed, not overruled", () => {
    const edge = corpus.graphEdges.find((e) => e.from === "muruatetu-2021" && e.to === "muruatetu");
    expect(edge.relation).toBe("narrowed");
    expect(corpus.graphNodes.find((n) => n.id === "muruatetu").treatmentStatus).toBe(
      "distinguished",
    );
  });
  it("derives hundreds of valid edges from briefs", () => {
    const existing = corpus.graphNodes.map((n) => ({
      id: n.id,
      label: n.label,
      citation: n.citation,
    }));
    const { nodes, edges } = buildCitationGraph({ briefs: corpus.briefs, existingNodes: existing });
    const ids = new Set([...existing.map((n) => n.id), ...nodes.map((n) => n.id)]);
    expect(edges.length).toBeGreaterThan(200);
    expect(edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
    expect(nodes.every((n) => n.id.length <= 64 && n.label.length <= 200)).toBe(true);
  });
});
