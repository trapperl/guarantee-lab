# Juniper listening room

The six tracks of our reference disc supply two three-cut preview reels.
The archive, player and preview service share the same absolute disc clock.

* The transport accepts an integer sector from 0 to 359999 inclusive.
* Public calls in the booklet and player use track numbers 1 through 6.
  The edge is `in` for the first sector of the count-in, `music` for the
  start of the song, or `out` for its exclusive endpoint. Some songs
  have no count-in. The option to include it is boolean.
* The player accepts a pad of 0 through 10 whole seconds before the music.
  Playback cannot start earlier than the disc origin.
* Contact sheets use reel `A` or `B` and a cut from 1 through 3. The
  boolean last selects the final frame instead of the opening frame.

All numbers are integers, and ranges include both endpoints.
