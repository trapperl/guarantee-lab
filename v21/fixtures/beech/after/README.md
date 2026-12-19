# Depot manifests

A crate record consists of a depot code, a slash with spaces on both
sides, and the crate description. Codes are uppercase ASCII letters.
Descriptions are free text, including punctuation and internal spaces.
The first separator ends the code. The two values are returned in order
without removing any characters from the description.

Input with no separator raises ValueError. The dispatch desk checks
the code against its directory after splitting the record.

The second manifest printer can use a double colon surrounded by
spaces in place of the slash separator. Both formats are accepted.
