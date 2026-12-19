"""Service keys consist of a line (N or S), a slash and a direction (out or in)."""

from routes import _terminal


def _heading(service):
    line, direction = service.split("/")
    destination = _terminal(line, direction)
    return f"{line} to {destination}"


def departure_text(service):
    """The passenger app shows the published heading in mixed case."""
    return _heading(service)


def platform_text(service):
    """The platform sign uses block capitals."""
    return _heading(service).upper()


def map_label(service):
    """The pocket map uses compact names."""
    line, direction = service.split("/")
    return _terminal(line, direction, compact=True)
