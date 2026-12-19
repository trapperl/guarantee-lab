from wordlist import tokens as _words


def _card_words(card, style):
    article = card["article"]
    noun = card["noun"]
    if article == "elided":
        joiner = "’" if style == "print" else "'"
        phrase = "l" + joiner + noun
    elif article == "none":
        phrase = noun
    else:
        phrase = article + " " + noun
    return _words(phrase)
