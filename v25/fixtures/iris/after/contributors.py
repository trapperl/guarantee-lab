from house_style import short_name as _credit


_NAMES = {
    "an": ["Anne-Marie", "North"],
    "eb": ["Eli", "Bell"],
    "gw": ["Gail Faye", "Wood"],
    "js": ["Jean-Paul", "Sorel"],
    "sa": ["Sara", "Ali"],
    "mt": ["Mei-Lin", "Tan"],
    "rp": ["Robin", "Park"],
    "ll": ["Lee", "Lo"],
}


def _display(person):
    given, family = _NAMES[person]
    return _credit(given, family)
