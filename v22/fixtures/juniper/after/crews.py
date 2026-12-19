def active_crews(week):
    crews = ["machine shop", "wood shop"]
    if week % 4 == 0:
        crews.append("finishing")
    return crews
