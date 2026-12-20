from contributors import _display as _artist


def _plate(number):
    # There are four plates in each issue. Plates 2 and 3 form a single spread.
    issue, index = divmod(number - 1, 4)
    if index in (1, 2):
        return _artist(["ll", "rp", "mt"][issue])
    return _artist("rp" if index == 0 else "ll")


def colophon(sheet, face):
    number = 2 * sheet - (1 if face == "recto" else 0)
    return f"Plate {number} / {_plate(number)}"


def studio_code(number):
    return _plate(number).split()[-1][:2].upper()


def joint_credit(sheet):
    """Does the leaf require credits for more than one illustrator?"""
    return _plate(2 * sheet - 1) != _plate(2 * sheet)
