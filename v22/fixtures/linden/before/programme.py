SATURDAY = [
    ("workshop", 540, 600),
    ("recording", 615, 705),
]
SUNDAY = [
    ("tour", 660, 720),
    ("rehearsal", 750, 825),
]


def teaching_minutes(sessions):
    return sum(end - start for _, start, end in sessions)
