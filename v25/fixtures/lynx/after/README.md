# Airport shuttle desk

Hotels book the shuttle by pickup point (`marina`, `museum`, `square` or
`harbor`), departure number (integer 1 through 18) and weekday (integer 0
through 6 starting on Monday). Desk functions accept those three arguments
in order. There is one departure per hour from 05:00 through 22:00 local
time. All combinations are valid. Returned clock numbers are minutes since
local midnight. Estimates on the printed boards are approximate.

The journey planner accepts a corridor (`pier`, `ring` or `central`),
a boolean express flag and a boolean rush flag. All combinations are valid.

Run `python3 -B -m unittest` in this directory.
