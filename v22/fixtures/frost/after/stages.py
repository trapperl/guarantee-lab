from billing import parse_acts

# The booking desk puts the headline act up front on each stage sheet.
BILLINGS = {
    "courtyard": "The Terns | Harbour Trio | Lumen",
    "cellar": "Amber Days | Jo Sparks",
}


def headliner(stage):
    lineup = parse_acts(BILLINGS[stage])
    return lineup[0]
