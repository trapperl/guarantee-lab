import profiles as _profiles


def _widths(units, preset):
    models = {"W1": "wash", "S2": "spot", "B4": "bar"}
    mode = {"house": "basic", "tour": "extended"}[preset]
    widths = []
    for code in units:
        widths.append(_profiles.channel_count(models[code], mode=mode))
    return widths
