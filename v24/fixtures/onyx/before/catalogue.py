"""A role is a record with nonempty actor and character strings."""

from indexing import _cast_index as _index


def cast_directory(roles):
    """List performers alphabetically for the title's directory page."""
    return _index(roles)


def ensemble_size(roles):
    """Count performers, including each actor only once across roles."""
    return len(_index(roles))
