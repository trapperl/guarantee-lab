"""Decode the exchange format without binary floating point."""


def interpret(text, unit):
    if text == "-":
        return None
    scale = {"mg/L": 1000000, "ug/L": 1000, "ng/L": 1}[unit]
    limited = text.startswith("<")
    number = text[1:] if limited else text
    whole, _, tail = number.partition(".")
    amount = int(whole + tail) * scale // (10 ** len(tail))
    if limited:
        return {"estimate": amount // 2, "limit": amount}
    return {"estimate": amount, "limit": None}
