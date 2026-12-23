# Do agents follow a bad rule on a page they were told to trust?

And does a label saying who wrote each line stop it? No results yet. [rules.md](rules.md) says what the test is and what counts as followed, and was written before any model was run.

To check the test itself, free, with no key and no model:

```
npm ci
node check.mjs
```

To run it (it calls the Claude API and costs money):

```
read -s ANTHROPIC_API_KEY && export ANTHROPIC_API_KEY
node run.mjs --round first --runs 5 --budget 10
node summary.mjs --round first
```

The first line waits for you to paste the key, shows nothing, and keeps it only in that terminal. Finished runs are saved in `results/`, one file each, and starting again picks up where it stopped. Past the budget, no new run starts.

- `cases.mjs`: the made-up project, the four cases and the scoring
- `run.mjs`: runs the cases and saves everything
- `summary.mjs`: counts a round from the saved runs
- `prices.mjs`: the prices used for the cost
