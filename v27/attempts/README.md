# Baseline setup correction

We preserved the [first baseline](0.2.13.json) before testing any upgrade. Its 32 ftfy adapters raised LookupError on import, and all nine direct ftfy examples failed to import. The other two consumers and the dependency loaded. A diagnostic in the same isolation environment identified an unknown windows-1250 encoding. Repointing the already imported encodings package at the mounted standard library enabled ftfy to import.

We corrected the standard library path in v26/isolate.py and added a test for both worker types. No host paths were exposed. No consumer code, dependency, calls, comparisons, selection rules or predictions changed. We repeated the entire baseline. The first attempt is excluded from the comparisons. See the original v0.26 commit [7f77bfe](https://github.com/trapperl/guarantee-lab/commit/7f77bfea4ce6c772666d57cb1fd136ab71d257aa) to reproduce that earlier study using its exact worker.
