# Iris annual

An annual binds three magazine issues, each with three features, 24 pages
and four separately numbered art plates. Feature pages start over in each
issue. Art plates are numbered continuously across the annual.

* Issues are `winter`, `spring` and `summer`, in that order. Pages run from
  1 to 24. Editions are `pocket` and `desk`.
* An accession is the one-digit issue number (1 to 3), a dot and the
  feature position (`a`, `b` or `c`). The signed option is boolean.
* Sheets run from 1 to 6, with faces `recto` and `verso`. The separate
  plate number runs from 1 to 12.
* The name formatter accepts one or two forenames separated by a single
  space and a single surname. Each forename may contain one internal
  hyphen. Name components use 1 to 24 ASCII letters, initial capital
  followed by lowercase. A surname is one such component.

Counts, pages and positions supplied as numbers are integers. All ranges
include both ends.
