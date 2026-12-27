"""allow guarded snapshot deletion for dev reset

Revision ID: a4d3f8c1b920
Revises: e16348441518
Create Date: 2026-12-27

"""

from collections.abc import Sequence

from alembic import op

revision: str = "a4d3f8c1b920"
down_revision: str | Sequence[str] | None = "e16348441518"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION reject_flight_snapshot_mutation() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF TG_OP = 'DELETE'
                AND current_setting('aeromind.allow_snapshot_reset', true) = 'on' THEN
                RETURN OLD;
            END IF;
            RAISE EXCEPTION 'FlightSnapshot rows are append-only';
        END;
        $$;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION reject_flight_snapshot_mutation() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'FlightSnapshot rows are append-only';
        END;
        $$;
        """
    )
