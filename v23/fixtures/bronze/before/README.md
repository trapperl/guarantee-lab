# Stockroom

Use `shelf.bin_card` with an item code and the packaging flag from
the stock record.

```python
from shelf import bin_card

card = bin_card("oats", bagged=False)
```
