# Terminal storage

Quotes use local terminal time on a fixed 24-hour day. The landing date is day
zero. Collection is available on one of the five following days. A prefiled
release leaves the gate twenty minutes before its scheduled window.

All public booking functions take a berth from `quay`, `rail`, `barge`, an
integer day from 1 through 5, a window from `dawn`, `lunch`, `swing`, `night`,
and a boolean prefiled flag, in that order. All combinations are valid. The
separate low-level storage quote accepts integer minutes from 0 through 10080
and a tariff from `dry`, `chilled`, `bonded`. Money is in cents.

Run `python3 -B -m unittest` in this directory.
