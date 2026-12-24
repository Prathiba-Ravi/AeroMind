"""correct schema design

Revision ID: e16348441518
Revises: 6671db5bec7f
Create Date: 2026-12-24 12:31:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e16348441518"
down_revision: str | Sequence[str] | None = "6671db5bec7f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

risk_level_type = postgresql.ENUM(
    "SAFE",
    "TIGHT",
    "AT_RISK",
    "MISSED",
    name="connection_risk_level",
    create_type=False,
)

AIRPORT_TIMEZONES = {
    "JFK": "America/New_York",
    "LAX": "America/Los_Angeles",
    "ORD": "America/Chicago",
    "ATL": "America/New_York",
    "SFO": "America/Los_Angeles",
    "SEA": "America/Los_Angeles",
    "BOS": "America/New_York",
    "MIA": "America/New_York",
    "DFW": "America/Chicago",
    "DEN": "America/Denver",
    "IAD": "America/New_York",
    "LAS": "America/Los_Angeles",
    "LHR": "Europe/London",
    "CDG": "Europe/Paris",
    "FRA": "Europe/Berlin",
    "AMS": "Europe/Amsterdam",
    "MAD": "Europe/Madrid",
    "FCO": "Europe/Rome",
    "ZRH": "Europe/Zurich",
    "IST": "Europe/Istanbul",
    "HND": "Asia/Tokyo",
    "NRT": "Asia/Tokyo",
    "SIN": "Asia/Singapore",
    "HKG": "Asia/Hong_Kong",
    "DEL": "Asia/Kolkata",
    "BOM": "Asia/Kolkata",
    "DXB": "Asia/Dubai",
    "DOH": "Asia/Qatar",
    "SYD": "Australia/Sydney",
    "MEL": "Australia/Melbourne",
}


def upgrade() -> None:
    op.add_column("airports", sa.Column("timezone", sa.String(length=64), nullable=True))
    values = ", ".join(
        f"WHEN '{iata}' THEN '{timezone}'" for iata, timezone in AIRPORT_TIMEZONES.items()
    )
    op.execute(
        f"UPDATE airports SET timezone = CASE iata_code {values} ELSE NULL END "
        "WHERE timezone IS NULL"
    )
    op.alter_column("airports", "timezone", existing_type=sa.String(length=64), nullable=False)

    op.execute(
        "DELETE FROM connection_analyses "
        "WHERE assessment = 'Sample tight connection: only 35 minutes are available.'"
    )
    risk_level_type.create(op.get_bind(), checkfirst=True)
    op.add_column(
        "connection_analyses",
        sa.Column("risk_level", risk_level_type, nullable=True),
    )
    op.execute(
        """
        UPDATE connection_analyses
        SET risk_level = (CASE
            WHEN risk_score <= 0.25 THEN 'SAFE'
            WHEN risk_score <= 0.50 THEN 'TIGHT'
            WHEN risk_score < 1.00 THEN 'AT_RISK'
            ELSE 'MISSED'
        END)::connection_risk_level
        """
    )
    op.alter_column("connection_analyses", "risk_level", nullable=False)
    op.drop_constraint("ck_connection_risk_score", "connection_analyses", type_="check")
    op.drop_column("connection_analyses", "risk_score")

    op.drop_constraint("ck_rescue_options_cost_nonnegative", "rescue_options", type_="check")
    op.drop_column("rescue_options", "estimated_cost")

    op.add_column(
        "chat_messages",
        sa.Column(
            "fact_references",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    op.drop_column("chat_messages", "fact_references")

    op.add_column(
        "rescue_options",
        sa.Column("estimated_cost", sa.Numeric(precision=10, scale=2), nullable=True),
    )
    op.create_check_constraint(
        "ck_rescue_options_cost_nonnegative",
        "rescue_options",
        "estimated_cost >= 0",
    )

    op.add_column(
        "connection_analyses",
        sa.Column("risk_score", sa.Numeric(precision=4, scale=3), nullable=True),
    )
    op.execute(
        """
        UPDATE connection_analyses
        SET risk_score = CASE risk_level
            WHEN 'SAFE' THEN 0.10
            WHEN 'TIGHT' THEN 0.40
            WHEN 'AT_RISK' THEN 0.80
            WHEN 'MISSED' THEN 1.00
        END
        """
    )
    op.alter_column("connection_analyses", "risk_score", nullable=False)
    op.drop_column("connection_analyses", "risk_level")
    risk_level_type.drop(op.get_bind(), checkfirst=True)
    op.create_check_constraint(
        "ck_connection_risk_score",
        "connection_analyses",
        "risk_score >= 0 AND risk_score <= 1",
    )

    op.drop_column("airports", "timezone")
