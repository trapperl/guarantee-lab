from manifest import unpack_record


def test_description():
    assert unpack_record("NORTH / hinges / brass") == ["NORTH", "hinges / brass"]


def test_short_code():
    assert unpack_record("S / bulbs") == ["S", "bulbs"]


def test_alternate_printer():
    assert unpack_record("EAST :: packing tape") == ["EAST", "packing tape"]
