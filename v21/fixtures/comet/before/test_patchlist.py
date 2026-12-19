from patchlist import fixtures


def test_reused_light():
    assert fixtures(["rim", "spot", "rim"]) == ["rim", "spot"]


def test_empty_stage():
    assert fixtures([]) == []
