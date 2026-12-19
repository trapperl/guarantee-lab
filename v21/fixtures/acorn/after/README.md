# Trail camera review

Camera events arrive in order as nonnegative integer seconds from the
start of a walk. Split them into bursts for the contact sheet. The gap
between successive events can be up to and including the configured
idle allowance. Every event appears once, even when a camera fires twice
in one second. The allowance is a positive integer in seconds.

A null entry records a power cycle. A burst cannot span a power cycle.
Only recorded frame times appear in the result.
