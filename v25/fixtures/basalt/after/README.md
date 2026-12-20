# Club sprint desk

These utilities reconcile training results from four timing systems. The official
precision is a hundredth of a second. A display with fewer digits discards the
remaining digits of the official result. Places are shared on ties. A record
must be beaten outright.

All numbers are integers and all bounds are inclusive.

* `clockbook.hundredths` takes nonnegative elapsed ticks up to one hour at
  200, 400, 1000 or 2000 ticks per second.
* `gates` takes 16-bit start and stop readings (0–65535) from a 200 Hz gate
  and an additive calibration offset of −10 to 10 ticks. There may be one
  counter wrap. The corrected interval must be 200–60000 ticks.
* `review` uses two camera stamps in SS+FFF format with two seconds digits
  from 00 to 59 and three frame digits from 000 to 399. Intervals run forward,
  possibly across a minute, for at least one second and less than a minute.
  Record times are 1–6000 hundredths.
* `relay` takes a list of 2–9 strictly increasing millisecond marks from
  0 to 3600000, a one-based leg number through the last interval and a
  neutral hold of 0–30000 ms to deduct from that leg. Net time must be at
  least a second. Rival times are a list of 0–15 results in hundredths,
  each in 100–360000.
* `finish` takes optical strip readings as [second, line] pairs, relative to
  the gun. Seconds range from 1 to 3599 and lines from 0 to 1999. The leader
  must finish no later than the rider.
