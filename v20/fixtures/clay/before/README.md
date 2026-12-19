# Kiln tickets

The wheel assigns numeric batch IDs. Older tickets print decimal digits with
optional leading zeros. Printed 007 and 7 refer to the same batch. The import
tool calls batch_number with the scanned text and skips malformed codes on
ValueError.
