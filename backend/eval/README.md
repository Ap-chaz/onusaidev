# Onus evaluation suite

A fixed set of questions (`dataset.json`) that scores the tutor, so a change to retrieval,
prompts or models shows up as a number.

```
npm run eval                          # offline: retrieval + deterministic grounded answers, no API calls
npm run eval:live -- --limit 8        # also asks the configured model (spends quota)
npm run eval -- --category kiswahili  # one category
npm run eval -- --json                # machine-readable
```

Categories: `named_case`, `concept`, `typo`, `kiswahili`, `statute`, `treatment`, `refusal`.

Per case it checks that the expected authority is retrieved (or that nothing is, for refusals),
that every citation in the answer matches a retrieved source, that the disclaimer is present,
and that overruled/narrowed authorities are flagged. Live mode adds: answer is in Kiswahili,
and the claim-level grounding check flags no unsupported statements.

`thresholds.json` holds the minimum pass rate per category. `tests/eval.test.js` runs the
offline suite in CI and fails if any category drops below its minimum. Raise a threshold when
you fix a gap; do not lower one to hide a regression.

Offline mode exercises lexical retrieval only; embeddings are not part of the offline score.
Add cases to `dataset.json` whenever production shows a question the tutor got wrong.
