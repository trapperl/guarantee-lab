# One-week stays

The four hotels offer stays of one to seven nights. Booking functions take
a hotel (`lake`, `park`, `dune` or `hill`), arrival and departure weekdays
(integers 0 to 6 with Monday at 0), and a channel (`direct`, `club` or
`agent`). Departure is the next occurrence of that weekday after check-in.
Matching weekdays mean a full week. All combinations are valid.

The lower-level points function accepts a nightly rate in integer cents from
1 through 20000, a night count from 1 through 7, and a boolean promotion flag.
Discounts are applied to the nightly price in cents. A promotional redemption
uses double points. Status and partner rewards use ordinary points.

Run `python3 -B -m unittest` from the directory containing this file.
