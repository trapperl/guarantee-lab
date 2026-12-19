from shelves import read_shelf

STOCK = {
    "brush": "BX-026",
    "rag": "BX-002",
    "glue": "CH-037",
}


def aisle_counts():
    counts = {}
    for location in STOCK.values():
        aisle = read_shelf(location)["aisle"]
        counts[aisle] = counts.get(aisle, 0) + 1
    return counts
