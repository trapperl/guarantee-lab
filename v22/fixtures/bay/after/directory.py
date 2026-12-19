from signage import room_label

EAST_WING = {12: "Purchasing", 14: "Timesheets", 17: "Travel claims"}


def directory_lines():
    return [f"{room_label(room)} — {topic}" for room, topic in EAST_WING.items()]
