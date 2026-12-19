# P3 bench logger

Each line contains a gauge name, a comma and a pressure sample.
The sample is an unsigned field of four ASCII digits (0 through 9).
Other alphabets and digit sets are outside the P3 protocol.
The reader drops malformed lines from the operator display.

A sample of `0984` represents 98.4 kPa. The archive stores the raw integer.
