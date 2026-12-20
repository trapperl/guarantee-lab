# Watershed notebooks

Volunteer teams submit one analyte per batch. Each source has its own recording
units. All estimates, baselines, blanks and thresholds use whole nanograms per
litre after import. Results below the reporting limit count as samples. They
cannot establish a confirmed peak. Missing results do not count.

## Formats

* `analytes.interpret` accepts a dash for missing or a nonnegative decimal in
  ng/L, ug/L or mg/L. Use 1–6 ASCII digits before the point, and if present
  1–3 digits after it. For ng/L use integers. Prefix a positive reporting
  limit with `<` in place of a measured value for a nondetect.
* Field readings are integers from −99999 to 99999 in thousandths of mg/L.
  A negative number denotes a nondetect at its absolute value. Null denotes
  a lost sample.
* Bench readings are a status letter (`R` for a reading, `L` for a nondetect)
  and exactly five ASCII digits in hundredths of ug/L, or a single dash for a
  missing result. An L code must have nonzero digits in aggregate.
* Vial readings are [instrument, limit, dilution]. Use whole ng/L from 0–9999
  for the instrument, 1–9999 for the limit and a dilution factor from 1–20.
  Compare before correcting for dilution.

## Batches

All lists contain 1–31 readings. Field flows are a parallel list of integers
from 0–50000 litres per minute. Bench thresholds are integers from 1–1000000.
Vial blanks are integers from 0–199980. Bulletin source names are `field`,
`bench` and `vial`. Pass a list of the corresponding readings in time order.
