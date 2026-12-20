# v0.26 prospective follow-up of recent Python changes

Do reviewers given Guarantee Lab find more reproducible compatibility concerns per pull request? How many alerts need investigation? This is a pilot with forward follow-up. The changes have already merged. We cannot establish that a finding was unknown to a maintainer at review time.

## Select before measuring

Use the 90 complete UTC days from September 21 through December 19, 2026 inclusive. Use GitHub's merge timestamp. Restrict to merged PRs and exclude backports, reverts, bots, drafts, dependency maintenance, security work, network or system administration, and changes primarily about tools, documentation, tests, typing, refactoring or performance with no intended functional change. Ignore subsequent project activity, issue outcomes and fixes during selection and review.

Target 25 distinct PRs in five tested Python projects. Take the first five contributing projects in this order, chosen for pure Python library code. For each, take up to 100 merged PRs sorted by creation time descending, breaking ties by higher PR number. Screen in that order. Skip duplicates. Log the individual reason for skipping each screened candidate. Stop when quotas are filled.

1. python/cpython, under Lib
2. django/django, under django
3. more-itertools/more-itertools, under more_itertools
4. pypa/packaging, under src/packaging
5. sphinx-doc/sphinx, under sphinx
6. python-babel/babel, under babel
7. pytest-dev/pytest, under src/_pytest
8. pypa/pip, under src/pip, excluding vendored files

Qualify a change to ordinary synchronous Python behavior in an existing .py library file. Require a supported public module function present on both sides that changes directly or plausibly calls a changed definition in that file. Require a plausible small, deterministic, JSON-compatible input and observable return or exception. Include bug fixes and features. Exclude methods alone, dynamic or compiled dependencies essential to the target behavior, I/O, unsafe execution, large changes over 500 changed lines of production Python, unavailable revision pairs, and cases with no inspectable relevant source. Judge feasibility from source only. Never import candidates to decide eligibility.

Start with five per project. Redistribute shortages one case per contributing project in the listed order, repeating until 25 or the lists are exhausted. Report shortfalls. Use the merge commit and its first parent as the unit. Flag rebase ambiguity, exclude if the effective patch does not contain the relevant change. Pin the selected source files and same-revision evidence. Prefer the first qualifying module by path. Use unmodified scoped snapshots, including changed tests when available and local import dependencies where feasible. Record omissions. A scoped module can differ from the installed package. Freeze the roster before running any calls. Do not replace failed cases.

## Paired reviews

Use two fresh contexts per PR, with identical title and source views, one per arm. Randomize which comes first with Python Random(26) on the ordered roster, distributing first positions as evenly as possible. No cross-review context, follow-up information, external search or direct project execution. Separation in the shared workspace relies on instructions. Reviewers know their tools. Both get source, shell analysis, and ordinary differential calls. Lab also gets the v0.24 tools through the same desk. Charge up to 12 inputs per reviewer across both versions, counting an internally repeated or traced input once. Log tool use and elapsed review time where available. No assumption of equal token or compute cost.

Allow only inert, small, ordinary library calls in fresh isolated workers with network, host writes and credential access denied. Never install project code. Inability to isolate or import is a recorded limitation. Retain quiet, uncertain, blocked and missing answers. Keep the original timestamped submissions before scoring. Do not contact maintainers or publish individual suspected bugs.

## Decisions and follow-up

For each PR and arm report at most one strongest concern. Require a concrete call, observed effect, a source citation and an explanation of a plausible violated obligation. Separately describe expected changes. Compare exact JSON returns or exception types, repeat twice afresh per revision using the same plain runner for both groups, and mark unknown or inconsistent results unverified. Deduplicate within PR. A changed output alone earns no concern credit.

The primary pilot count is PRs with a reviewer-raised concern whose changed result reproduces, per 25 selected PRs per arm or actual enrollment if smaller. Show paired wins, ties and losses, quiet reviews, blocked or incomplete reviews, inputs, attempts and rejected requests. Report unverified alerts and those judged intended separately. Use independent review of the sources and reproducer to classify alerts as supported compatibility concern, intended, unsupported or unresolved. Keep all original classifications. No later judgments enter the baseline.

At 90 days after the review, look for a matching maintainer acknowledgement, reverting change or later fix on the same input. Record the dated source and recheck the example before crediting a fix. Track documented intent and explicit dismissals separately. Silence stays unresolved. Record previously known concerns separately from later confirmation. Include later fixes on quiet PRs when identifiable. Report counts with denominators. This selected sample cannot estimate general recall or a production false-positive rate.
