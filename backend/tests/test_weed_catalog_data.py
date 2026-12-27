"""The field guide is typed in by hand: check what the screens rely on."""
from models import WeedAppearanceOut, WeedHabitatOut, WeedRemovalOut
from services.weed_catalog_data import LATIN_SYNONYMS, WEEDS, WEEDS_EN

SLUGS = [w["slug"] for w in WEEDS]


def test_every_plant_is_complete_in_both_languages():
    assert len(SLUGS) == len(set(SLUGS)) == 40
    assert set(WEEDS_EN) == set(SLUGS)
    assert set(LATIN_SYNONYMS) <= set(SLUGS)
    for weed in WEEDS:
        assert weed["common_name_nl"] and weed["latin_name"] and weed["interesting"]
        WeedAppearanceOut(**weed["appearance"])
        WeedHabitatOut(**weed["habitat"])
        WeedRemovalOut(**weed["removal"])
        assert all(text.strip() for text in WEEDS_EN[weed["slug"]])


def test_dangerous_plants_are_never_called_edible():
    """Cow parsley passes for hemlock; coltsfoot harms the liver."""
    edible = {w["slug"] for w in WEEDS if w["edible"]}
    assert not edible & {
        "fluitenkruid", "klein-hoefblad", "jacobskruiskruid", "tuinwolfsmelk",
        "zwarte-nachtschade", "heermoes", "kruipende-boterbloem", "scherpe-boterbloem",
    }
    cow_parsley = next(w for w in WEEDS if w["slug"] == "fluitenkruid")
    assert "scheerling" in cow_parsley["appearance"]["distinguishing"]
    assert "hemlock" in WEEDS_EN["fluitenkruid"][2]
