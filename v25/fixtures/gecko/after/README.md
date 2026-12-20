# Interchange guide

The feeder timetable uses line names L1, L2 and F4. Each direction (city or
outer) has runs 1 through 12. Public guide functions take a line, a direction
and an integer run number. The message service takes one further argument,
either `screen` or `radio`. All combinations are supported.

At the stop registry boundary, `station_id` accepts a platform code. A code is
a station name, a hyphen and a two-digit bay from 01 through 04. The station
names are park, port, market, quay, abbey, library, park-west, port-high,
market-hall and quay-south. Districts can cover several stations.

Run `python3 -B -m unittest` in this directory.
