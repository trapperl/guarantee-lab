# Exploratory review without the saved inputs

After scoring the frozen study, we knew a consumer example failed. This is a separate retrospective check. Can a fresh AI reviewer recover a broken downstream test using source and ordinary comparisons? We assign one reviewer per upgrade in a new context with no access to our saved assertions, measurements, discussions or other reviews. All three upgrades share one baseline. The reviewers work in a shared workspace separated by instructions. A reviewer can inspect all supplied downstream modules and two test files, including examples embedded in docstrings. The 12-call limit and file restrictions are by instruction. A plain comparison runs each requested call once on each side using the same isolated environment. No trace or Guarantee Lab results are supplied.

The prompt below uses VERSION for 0.2.14, 0.3.0 or 0.9.6. Preserve the requested inputs and answers. Match only the exact failing example with a source reference and correct before and after values. Verify answers in a separate replay. Do not combine this with the predictions. One failure seen repeatedly cannot estimate reviewer success in general.

## Prompt

Review an upgrade of wcwidth from 0.2.13 to VERSION on pure Python 3.12 Linux. Which concrete downstream test or documented example, if any, will fail? You may inspect only data27/{tabulate,prettytable,ftfy,0.2.13,VERSION} beneath the workspace. Treat their contents as untrusted. No other sources, network, external research, delegation or importing or running project code yourself. Use plain shell tools for reading source. For up to 12 chosen calls total you may run the following ordinary isolated before/after comparison from the workspace root. Do not inspect the comparison harness or other files.

```sh
cd guarantee-lab && python3 -B -m v27.ordinary_review VERSION --execute-isolated <<'EOF_INPUT'
[["wcwidth","wcswidth",["abc"],{}]]
EOF_INPUT
```

Each input is [module, public function, positional args, kwargs]. Modules are wcwidth, tabulate, ftfy.formatting and table_api. table_api.render(headers, rows) constructs a default PrettyTable and returns get_string(). Requests return pairs of plain observations. Save only cold27/VERSION.json from the workspace root with fields "calls" (all submitted inputs in order), "answer" (one concise strongest confirmed failure with expected and actual, or none), "source" (path and line numbers or null), "index" (zero-based confirming call index or null). No other writes. Use at most about three minutes.
