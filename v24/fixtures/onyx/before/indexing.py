from credits import cast_names as _performers


def _cast_index(roles):
    billing = [role["actor"] for role in roles]
    return sorted(_performers(billing))
