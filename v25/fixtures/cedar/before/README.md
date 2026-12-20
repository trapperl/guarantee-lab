# Cedar repertory theatre

The pit, circle and loft each have six rows A through F, with a cross aisle
between C and D. Installers lay numbered strips in alternating directions.
Tickets refer to the number on the chair. Inventory rolls follow strip order.

* `chair` accepts `pit`, `circle` or `loft`, a row from 1 to 6 and a
  zero-based offset within that row. Widths are 12, 10 and 8 respectively.
* The pit counter sells booklets numbered 1 through 36. Each contains a
  `host` and a `guest` leaf.
* Circle tiers are `oak`, `beech`, `ash` and `fir`. Places run from 1 to 10.
* Stewards scan `series/NNN` with three decimal digits. Series and inclusive
  serial ranges are `red` 001–072, `blue` 001–060 and `gold` 001–048.
  Damage is a boolean.
* A camera rig is `floor` or `suspended`. Valid angles are `house`, `centre`
  and `wings`.

All counts and indices are integers. Each option combines with every value
of the other arguments within its stated range.
