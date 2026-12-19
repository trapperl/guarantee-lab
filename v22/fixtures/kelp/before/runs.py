STANDING_LOADS = {
    "river": [
        {"stop": 7, "tag": "PX9"},
        {"stop": 7, "tag": "AX4"},
        {"stop": 3, "tag": "BY8"},
    ],
    "station": [
        {"stop": 4, "tag": "GT5"},
    ],
}


def dock_for(run):
    return "south" if run == "river" else "east"
