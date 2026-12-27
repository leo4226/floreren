"""Fill the field guide, so people can log a wild plant they spot.

`weed_species` existed since 0001 but was only ever filled by a script nobody
ran against production, so identifying a wild plant never offered to log it.
Adds the 40 entries that are missing; existing rows and sightings are untouched.

Revision ID: 0088
Revises: 0087
Create Date: 2026-12-27
"""
import json

import sqlalchemy as sa
from alembic import op

from services.weed_catalog_data import WEEDS

revision = "0088"
down_revision = "0087"
branch_labels = None
depends_on = None


def upgrade() -> None:
    insert = sa.text(
        """
        INSERT INTO weed_species
            (slug, common_name_nl, latin_name, family, common_names,
             appearance_json, habitat_json, removal_json,
             edible, edible_note, interesting, native_to_nl)
        VALUES
            (:slug, :common_name_nl, :latin_name, :family, :common_names,
             :appearance, :habitat, :removal,
             :edible, :edible_note, :interesting, :native_to_nl)
        ON CONFLICT (slug) DO NOTHING
        """
    )
    bind = op.get_bind()
    # Rows once inserted with a fixed id leave the id counter behind, and the
    # first insert here would then collide with them.
    bind.execute(sa.text(
        "SELECT setval(pg_get_serial_sequence('weed_species', 'id'), "
        "(SELECT COALESCE(MAX(id), 0) + 1 FROM weed_species), false)"
    ))
    bind.execute(insert, [
        {
            **{k: w.get(k) for k in (
                "slug", "common_name_nl", "latin_name", "family",
                "edible", "edible_note", "interesting", "native_to_nl",
            )},
            "common_names": json.dumps(w.get("common_names", []), ensure_ascii=False),
            "appearance": json.dumps(w["appearance"], ensure_ascii=False),
            "habitat": json.dumps(w["habitat"], ensure_ascii=False),
            "removal": json.dumps(w["removal"], ensure_ascii=False),
        }
        for w in WEEDS
    ])


def downgrade() -> None:
    # Entries somebody has logged a sighting of stay: the sighting needs them.
    op.get_bind().execute(
        sa.text(
            """
            DELETE FROM weed_species
            WHERE slug = ANY(:slugs)
              AND NOT EXISTS (
                  SELECT 1 FROM weed_sightings s WHERE s.weed_id = weed_species.id
              )
            """
        ),
        {"slugs": [w["slug"] for w in WEEDS]},
    )
