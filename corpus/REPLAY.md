# Replay one public Java regression

The optional adapter runs the original Defects4J triggering method on the buggy and fixed project versions. It uses Python's standard library. The default Guarantee Lab benchmark never invokes this command.

## Requirements

Use Python 3.9 or later on a POSIX host and a trusted, initialized Defects4J Git checkout at [8c16da8](https://github.com/rjust/defects4j/tree/8c16da8230843cdc918eaf4ddb449637f02b83c6). Follow the [upstream setup instructions](https://github.com/rjust/defects4j/blob/8c16da8230843cdc918eaf4ddb449637f02b83c6/README.md) for Java 11, Git, Subversion, Perl, its dependencies and the project repositories. Use the checkout root, containing an executable `framework/bin/defects4j`. Keep tracked framework files unchanged. Both the checkout and temporary root need simple absolute paths containing letters, digits, underscores, periods, hyphens and slashes.

Run in a disposable environment without secrets. Defects4J builds and tests historical project code and may download dependencies. Temporary directories separate checkouts and prevent reuse of old logs. They provide no security isolation. Use a trusted installation and dependency caches. The wrapper uses argument lists with the shell disabled. The upstream build tools control their own subprocesses.

## Run

From the Guarantee Lab repository root, specify a single exact ID from [development.json](development.json). No other case input, suite selection or arbitrary test command is accepted.

```sh
python3 -B corpus/replay.py Cli-5 --defects4j /path/to/defects4j > cli-5-java.json
```

Each subprocess has a 900-second limit by default. Use `--timeout 1800` for slower builds. The wrapper sets the timezone to America/Los_Angeles. It checks the protocol pin, active-bug revision pair, recorded trigger blob and exact method name before asking Defects4J to build anything. Defects4J constructs the buggy version by applying a source patch to its prepared fixed checkout. The two historical revision IDs are provenance from the active-bug table. The adapter checks the prepared project's ID and version in each checkout.

For each version in turn, the wrapper performs `defects4j checkout` in a new directory and invokes `defects4j test -t CLASS::METHOD` with that directory as its workspace. Only the named method may appear in the [JUnit formatter](https://github.com/rjust/defects4j/blob/8c16da8230843cdc918eaf4ddb449637f02b83c6/framework/lib/formatter/src/edu/washington/cs/mut/testrunner/Formatter.java) start log. The [test command](https://github.com/rjust/defects4j/blob/8c16da8230843cdc918eaf4ddb449637f02b83c6/framework/bin/d4j/d4j-test) summary and failure log must agree. Both workspaces are discarded when the replay ends.

| Exit | Result | Interpretation |
|---|---|---|
| 0 | `reproduced` | The selected method failed on the buggy checkout and ran with zero failures on the fixed checkout. |
| 1 | `not-reproduced` | Both runs yielded interpretable evidence, but the observed outcomes differed from the expected pair. |
| 2 | `unassessed` | Setup, selection, checkout, build or evidence checks failed, or a command timed out. Invalid command-line syntax also exits 2. |

The result goes to stdout as JSON. Command-line usage errors go to stderr. Parameterized names, unexpected test runs, class-level failures, absent start records and contradictory logs are conservatively unassessed. The wrapper checks the named failure and outcome, without establishing that every stack frame or cause matches the historical report.

**Keep this evidence separate.** A reproduced Java trigger documents one method on two prepared versions. It cannot establish that the reduced model captures every behavior of the Java project. It neither changes the finite-model score nor runs native Rattle or AnTT verification.

## Test the wrapper offline

```sh
python3 -B -m unittest discover -s corpus -p 'test_replay.py' -v
```

These tests use temporary fixture files and simulated commands. No actual Defects4J project was checked out or tested when this wrapper was prepared.
