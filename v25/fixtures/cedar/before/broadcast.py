from inventory import _location as _reserve


def _tripod(angle):
    # Use the last row of the loft for cameras aimed at the stage.
    return _reserve("loft", {"house": 41, "centre": 43, "wings": 46}[angle])


def _gantry(angle):
    return "bridge-" + angle


def camera_hold(rig, angle):
    """Tripods occupy a patron seat. Suspended cameras use the lighting bridge."""
    allocate = {"floor": _tripod, "suspended": _gantry}[rig]
    return allocate(angle)
