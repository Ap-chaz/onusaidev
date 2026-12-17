import fs from "node:fs";

import { describe, expect, it } from "vitest";

import { createCorpusRetriever } from "../eval/run.js";
import {
  detectSupplementaryIssues,
  pickGraphNeighbours,
  relatedSourcesForIssue,
  termOverlap,
} from "../src/services/issue-expansion.js";
import { runCompletenessCheck } from "../src/integrations/problem-pipeline.js";

const corpus = JSON.parse(
  fs.readFileSync(new URL("../database/seeds/data/study-corpus.json", import.meta.url), "utf8"),
);

const PHILIP_JIM =
  "Philip advertised his house for Kshs. 3,700,000. Jim offered Kshs. 3,670,000. On Monday Philip wrote offering it for Kshs. 3,680,500, open until Friday noon. On Wednesday evening Jim's brother Garrett told him Philip's son-in-law had bought the house earlier that day. Jim immediately posted a letter accepting Kshs. 3,680,500. Philip replied 'You are too late.' Advise Jim.";

const SPOTTED = [
  {
    doctrine_tag: "revocation_via_third_party",
    doctrine_name: "Revocation via third party",
    issue: "Whether Garrett's information revoked the offer",
  },
  {
    doctrine_tag: "revocation_before_deadline",
    doctrine_name: "Revocation before deadline",
    issue: "Whether Philip could revoke before Friday noon",
  },
  {
    doctrine_tag: "postal_rule",
    doctrine_name: "Postal rule",
    issue: "Whether the posted acceptance formed a contract",
  },
];

describe("supplementary issue detection", () => {
  it("finds the counter-offer and advertisement points the spotter skipped", () => {
    const keys = detectSupplementaryIssues(PHILIP_JIM, SPOTTED).map((d) => d.key);
    expect(keys).toContain("counter_offer");
    expect(keys).toContain("invitation_to_treat");
    // already covered by the spotted issues
    expect(keys).not.toContain("postal_rule");
    expect(keys).not.toContain("revocation_third_party");
    expect(keys).not.toContain("option_period");
  });
  it("detects nothing for an unrelated problem", () => {
    expect(
      detectSupplementaryIssues(
        "A driver hit a pedestrian crossing the road. Advise the pedestrian.",
        [],
      ),
    ).toEqual([]);
  });
  it("each supplementary query retrieves its authority from the corpus", async () => {
    const retrieve = createCorpusRetriever(corpus);
    const wanted = {
      counter_offer: "hyde",
      invitation_to_treat: "partridge-v-crittenden",
      past_consideration: "roscorla",
    };
    for (const d of detectSupplementaryIssues(PHILIP_JIM, [])) {
      const ids = (await retrieve(d.query, "all")).sources.map((s) => s.id);
      if (wanted[d.key]) expect(ids, d.key).toContain(wanted[d.key]);
      else expect(ids.length, d.key).toBeGreaterThan(0);
    }
  });
});

describe("related authorities per issue", () => {
  const pool = corpus.sources.filter((s) =>
    [
      "dickinson",
      "routledge",
      "adams-lindsell",
      "byrne",
      "henthorn",
      "roscorla",
      "currie-misa",
      "tinn",
    ].includes(s.id),
  );
  it("lets an authority retrieved for another issue serve the issue it fits", () => {
    const issue = SPOTTED[1];
    const related = relatedSourcesForIssue({ issue, coveringIds: new Set(["dickinson"]), pool });
    expect(related.map((s) => s.id)).toContain("routledge");
  });
  it("does not offer unrelated authorities", () => {
    const issue = {
      doctrine_tag: "postal_rule",
      issue: "Whether a posted acceptance is effective on posting",
    };
    const related = relatedSourcesForIssue({ issue, coveringIds: new Set(), pool });
    expect(related.map((s) => s.id)).not.toContain("roscorla");
  });
  it("adds relevant authorities one citation away, not irrelevant ones", () => {
    const allSources = corpus.sources;
    const briefs = [{ id: "dickinson", citedAuthorities: ["stevenson", "roscorla"], citedBy: [] }];
    const picked = pickGraphNeighbours({
      briefs,
      allSources,
      haveIds: new Set(["dickinson"]),
      issues: SPOTTED,
    });
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(picked.map((s) => s.id)).not.toContain("roscorla");
  });
  it("termOverlap is directional and ignores stopwords", () => {
    expect(termOverlap("revoke the offer", "an offer may be revoked")).toBeGreaterThan(0.4);
    expect(termOverlap("", "anything")).toBe(0);
  });
});

describe("per-issue authority check", () => {
  const sources = [
    {
      id: "dickinson",
      title: "Dickinson v Dodds",
      shortLabel: "Dickinson",
      citation: "(1876) 2 Ch D 463",
    },
    {
      id: "routledge",
      title: "Routledge v Grant",
      shortLabel: "Routledge",
      citation: "(1828) 4 Bing 653",
    },
  ];
  const draft = (ids) => ({
    sections: [
      {
        party: "Jim",
        doctrine_tag: "revocation_before_deadline",
        doctrine: "Revocation",
        issue: "i",
        rule: "r",
        application: "a",
        conclusion: "c",
        authority_ids: ids,
      },
    ],
  });
  const issuesWith = (related) => [
    {
      party: "Jim",
      doctrine_tag: "revocation_before_deadline",
      covered: true,
      coveringSources: [sources[0]],
      relatedSources: related,
    },
  ];
  it("flags an authority outside the issue's covering and related sources", () => {
    const r = runCompletenessCheck({
      facts: {},
      spottedIssues: [],
      draft: draft(["routledge"]),
      sources,
      issuesWithCoverage: issuesWith([]),
    });
    expect(r.problems.join(" ")).toMatch(/routledge.*not retrieved for that issue/);
  });
  it("accepts a related authority", () => {
    const r = runCompletenessCheck({
      facts: {},
      spottedIssues: [],
      draft: draft(["routledge"]),
      sources,
      issuesWithCoverage: issuesWith([sources[1]]),
    });
    expect(r.problems.join(" ")).not.toMatch(/not retrieved for that issue/);
  });
});

import { sanitizeProblemAnalysis, isRealPartyName } from "../src/services/issue-expansion.js";
import { runCompletenessCheck as runCheck } from "../src/integrations/problem-pipeline.js";

describe("sanitizeProblemAnalysis", () => {
  const facts = {
    parties: [
      {
        name: "Jim",
        role: "buyer",
        key_facts: ["posted acceptance on Wednesday 2026", "offered Ksh 3,670,000"],
      },
      { name: "Philip", role: "seller", key_facts: [] },
      { name: "Garrett", role: "claimant", key_facts: ["told Jim the house was sold"] },
      { name: "On Monday Philip", role: "claimant", key_facts: [] },
      { name: "Ksh", role: "claimant", key_facts: [] },
      { name: "You", role: "claimant", key_facts: [] },
    ],
  };
  const issues = [
    { party: "Jim", doctrine_tag: "revocation_via_third_party" },
    { party: "Karen Campus", doctrine_tag: "sfl_jurisprudence_schools" },
    { party: "Jim", doctrine_tag: "general_legal_issue" },
    { party: "You", doctrine_tag: "const_t_integrity" },
  ];

  it("drops invented parties and generic issues, and demotes bystanders", () => {
    const out = sanitizeProblemAnalysis(facts, issues);
    expect(out.facts.parties.map((p) => p.name)).toEqual(["Jim", "Philip", "Garrett"]);
    expect(out.facts.parties.find((p) => p.name === "Garrett").role).toBe("witness");
    expect(out.facts.parties.find((p) => p.name === "Jim").role).toBe("buyer");
    expect(out.issues.map((i) => i.doctrine_tag)).toEqual(["revocation_via_third_party"]);
  });

  it("recognises real party names", () => {
    expect(isRealPartyName("Jim")).toBe(true);
    expect(isRealPartyName("Mary Wanjiku")).toBe(true);
    expect(isRealPartyName("On Monday Philip")).toBe(false);
    expect(isRealPartyName("Kshs. 3,680,500")).toBe(false);
  });

  it("no longer fails the completeness check on bystanders, trivial numbers or gap issues", () => {
    const { facts: f, issues: iss } = sanitizeProblemAnalysis(facts, issues.slice(0, 1));
    const draft = {
      sections: [
        {
          party: "Jim",
          doctrine_tag: "revocation_via_third_party",
          issue: "Whether the offer was revoked.",
          application:
            "Jim posted acceptance on Wednesday after learning of the sale; he had offered Ksh 3,670,000.",
          counter_argument: "",
          conclusion: "Revoked.",
          authority_ids: [],
        },
      ],
    };
    const res = runCheck({
      facts: f,
      spottedIssues: iss,
      draft,
      sources: [],
      issuesWithCoverage: [],
    });
    expect(res.problems ?? res).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/Missing section/)]),
    );
  });
});

describe("sanitizeProblemAnalysis: advising the seller", () => {
  it("treats a seller as a subject when issues were spotted for them", () => {
    const out = sanitizeProblemAnalysis(
      {
        parties: [
          { name: "Mary", role: "seller", key_facts: [] },
          { name: "Byrne", role: "buyer", key_facts: [] },
        ],
      },
      [{ party: "Mary", doctrine_tag: "revocation_of_offer" }],
    );
    expect(out.facts.parties.find((p) => p.name === "Mary").role).toBe("claimant");
    const draft = {
      sections: [
        {
          party: "Mary",
          doctrine_tag: "revocation_of_offer",
          issue: "x",
          application: "y",
          conclusion: "z",
          authority_ids: [],
        },
      ],
    };
    const res = runCheck({
      facts: out.facts,
      spottedIssues: out.issues,
      draft,
      sources: [],
      issuesWithCoverage: [],
    });
    expect(JSON.stringify(res)).not.toMatch(/improperly treated as a claimant/);
  });
});

import { issuesNeedingBoost } from "../src/services/issue-expansion.js";

describe("issuesNeedingBoost and organisation names", () => {
  it("finds a spotted advertisement issue that has no sources", () => {
    const entries = [
      {
        iss: { doctrine_tag: "counter_offer", issue: "Counter-offer" },
        issSources: [{ id: "hyde" }],
      },
      {
        iss: {
          doctrine_tag: "advertisement_offer",
          issue: "Whether Philip's advertisement was an offer",
        },
        issSources: [],
      },
    ];
    const out = issuesNeedingBoost("Philip advertised his house for Kshs. 3,700,000.", entries);
    expect(out).toHaveLength(1);
    expect(out[0].entry).toBe(entries[1]);
    expect(out[0].query).toMatch(/Partridge/);
  });

  it("does nothing when the issue already has sources or the facts do not raise it", () => {
    const covered = [
      { iss: { issue: "advertisement" }, issSources: [{ id: "partridge-v-crittenden" }] },
    ];
    expect(issuesNeedingBoost("Philip advertised his house.", covered)).toEqual([]);
    expect(
      issuesNeedingBoost("Jim posted a letter.", [{ iss: { issue: "advert" }, issSources: [] }]),
    ).toEqual([]);
  });

  it("does not treat a campus or exam header as a party", () => {
    expect(isRealPartyName("Karen Campus")).toBe(false);
    expect(isRealPartyName("JKUAT")).toBe(false);
    expect(isRealPartyName("Garrett")).toBe(true);
  });
});
