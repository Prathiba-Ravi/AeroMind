"""create core database schema

Revision ID: 6671db5bec7f
Revises:
Create Date: 2026-12-24 12:03:53.000291

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "6671db5bec7f"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

data_source_type = postgresql.ENUM(
    "MOCK",
    "LIVE",
    "CACHED",
    "UNAVAILABLE",
    name="data_source",
    create_type=False,
)
flight_status_type = postgresql.ENUM(
    "scheduled",
    "delayed",
    "cancelled",
    "boarding",
    "departed",
    "landed",
    "diverted",
    name="flight_status",
    create_type=False,
)
message_role_type = postgresql.ENUM(
    "user",
    "assistant",
    "system",
    name="message_role",
    create_type=False,
)


def upgrade() -> None:
    bind = op.get_bind()
    data_source_type.create(bind, checkfirst=True)
    flight_status_type.create(bind, checkfirst=True)
    message_role_type.create(bind, checkfirst=True)

    op.create_table(
        "airports",
        sa.Column("iata_code", sa.String(length=3), nullable=False),
        sa.Column("icao_code", sa.String(length=4), nullable=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("city", sa.String(length=120), nullable=False),
        sa.Column("country_code", sa.String(length=2), nullable=False),
        sa.Column("latitude", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("longitude", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("is_sample", sa.Boolean(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("length(iata_code) = 3", name="ck_airports_iata_code_length"),
        sa.CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_airports_latitude"),
        sa.CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_airports_longitude"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("iata_code"),
        sa.UniqueConstraint("icao_code"),
    )
    op.create_index("ix_airports_city_country", "airports", ["city", "country_code"])

    op.create_table(
        "airlines",
        sa.Column("code", sa.String(length=8), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("is_fictional", sa.Boolean(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )

    op.create_table(
        "users",
        sa.Column("external_auth_id", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
        sa.UniqueConstraint("external_auth_id"),
    )

    op.create_table(
        "flights",
        sa.Column("airline_id", sa.Uuid(), nullable=False),
        sa.Column("flight_number", sa.String(length=16), nullable=False),
        sa.Column("origin_airport_id", sa.Uuid(), nullable=False),
        sa.Column("destination_airport_id", sa.Uuid(), nullable=False),
        sa.Column("scheduled_departure_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("scheduled_arrival_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", flight_status_type, nullable=False),
        sa.Column("data_source", data_source_type, nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "scheduled_arrival_at > scheduled_departure_at",
            name="ck_flights_scheduled_arrival_after_departure",
        ),
        sa.CheckConstraint(
            "origin_airport_id != destination_airport_id",
            name="ck_flights_distinct_airports",
        ),
        sa.ForeignKeyConstraint(["airline_id"], ["airlines.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["destination_airport_id"], ["airports.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["origin_airport_id"], ["airports.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "airline_id",
            "flight_number",
            "scheduled_departure_at",
            name="uq_flights_airline_number_departure",
        ),
    )
    op.create_index("ix_flights_departure_at", "flights", ["scheduled_departure_at"])
    op.create_index(
        "ix_flights_route_departure",
        "flights",
        ["origin_airport_id", "destination_airport_id", "scheduled_departure_at"],
    )

    op.create_table(
        "disruption_events",
        sa.Column("flight_id", sa.Uuid(), nullable=True),
        sa.Column("dedupe_key", sa.String(length=255), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("data_source", data_source_type, nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["flight_id"], ["flights.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("dedupe_key", name="uq_disruption_events_dedupe_key"),
    )
    op.create_index(
        "ix_disruption_events_flight_occurred",
        "disruption_events",
        ["flight_id", "occurred_at"],
    )

    op.create_table(
        "flight_snapshots",
        sa.Column("flight_id", sa.Uuid(), nullable=False),
        sa.Column("status", flight_status_type, nullable=False),
        sa.Column("estimated_departure_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("estimated_arrival_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("data_source", data_source_type, nullable=False),
        sa.Column(
            "fetched_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["flight_id"], ["flights.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_flight_snapshots_flight_fetched_at",
        "flight_snapshots",
        ["flight_id", "fetched_at"],
    )
    op.create_index("ix_flight_snapshots_content_hash", "flight_snapshots", ["content_hash"])
    op.execute(
        """
        CREATE FUNCTION reject_flight_snapshot_mutation() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'FlightSnapshot rows are append-only';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER flight_snapshots_append_only
        BEFORE UPDATE OR DELETE ON flight_snapshots
        FOR EACH ROW EXECUTE FUNCTION reject_flight_snapshot_mutation();
        """
    )

    op.create_table(
        "journeys",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_journeys_user_created_at", "journeys", ["user_id", "created_at"])

    op.create_table(
        "journey_segments",
        sa.Column("journey_id", sa.Uuid(), nullable=False),
        sa.Column("flight_id", sa.Uuid(), nullable=False),
        sa.Column("sequence_number", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.CheckConstraint(
            "sequence_number > 0",
            name="ck_journey_segments_sequence_positive",
        ),
        sa.ForeignKeyConstraint(["flight_id"], ["flights.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["journey_id"], ["journeys.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "journey_id",
            "sequence_number",
            name="uq_journey_segments_sequence",
        ),
    )
    op.create_index("ix_journey_segments_flight_id", "journey_segments", ["flight_id"])

    op.create_table(
        "alerts",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("journey_id", sa.Uuid(), nullable=True),
        sa.Column("disruption_event_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["disruption_event_id"], ["disruption_events.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["journey_id"], ["journeys.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_alerts_user_created_at", "alerts", ["user_id", "created_at"])
    op.create_index("ix_alerts_user_read_at", "alerts", ["user_id", "read_at"])

    op.create_table(
        "connection_analyses",
        sa.Column("journey_id", sa.Uuid(), nullable=False),
        sa.Column("inbound_segment_id", sa.Uuid(), nullable=False),
        sa.Column("outbound_segment_id", sa.Uuid(), nullable=False),
        sa.Column("minimum_minutes", sa.Integer(), nullable=False),
        sa.Column("available_minutes", sa.Integer(), nullable=False),
        sa.Column("risk_score", sa.Numeric(precision=4, scale=3), nullable=False),
        sa.Column("assessment", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "minimum_minutes >= 0",
            name="ck_connection_minimum_nonnegative",
        ),
        sa.CheckConstraint(
            "risk_score >= 0 AND risk_score <= 1",
            name="ck_connection_risk_score",
        ),
        sa.ForeignKeyConstraint(
            ["inbound_segment_id"], ["journey_segments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["outbound_segment_id"], ["journey_segments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["journey_id"], ["journeys.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "journey_id",
            "inbound_segment_id",
            "outbound_segment_id",
            name="uq_connection_analyses_segment_pair",
        ),
    )
    op.create_index(
        "ix_connection_analyses_journey_id",
        "connection_analyses",
        ["journey_id"],
    )

    op.create_table(
        "rescue_options",
        sa.Column("connection_analysis_id", sa.Uuid(), nullable=False),
        sa.Column("replacement_flight_id", sa.Uuid(), nullable=True),
        sa.Column("option_type", sa.String(length=64), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("estimated_cost", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("estimated_cost >= 0", name="ck_rescue_options_cost_nonnegative"),
        sa.ForeignKeyConstraint(
            ["connection_analysis_id"], ["connection_analyses.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["replacement_flight_id"], ["flights.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_rescue_options_analysis_id",
        "rescue_options",
        ["connection_analysis_id"],
    )

    op.create_table(
        "chat_messages",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("journey_id", sa.Uuid(), nullable=True),
        sa.Column("role", message_role_type, nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role IN ('user', 'assistant', 'system')",
            name="ck_chat_messages_role",
        ),
        sa.ForeignKeyConstraint(["journey_id"], ["journeys.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_chat_messages_user_created_at", "chat_messages", ["user_id", "created_at"])
    op.create_index(
        "ix_chat_messages_journey_created_at",
        "chat_messages",
        ["journey_id", "created_at"],
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS flight_snapshots_append_only ON flight_snapshots")
    op.execute("DROP FUNCTION IF EXISTS reject_flight_snapshot_mutation()")
    op.drop_index("ix_chat_messages_journey_created_at", table_name="chat_messages")
    op.drop_index("ix_chat_messages_user_created_at", table_name="chat_messages")
    op.drop_table("chat_messages")
    op.drop_index("ix_rescue_options_analysis_id", table_name="rescue_options")
    op.drop_table("rescue_options")
    op.drop_index("ix_connection_analyses_journey_id", table_name="connection_analyses")
    op.drop_table("connection_analyses")
    op.drop_index("ix_alerts_user_read_at", table_name="alerts")
    op.drop_index("ix_alerts_user_created_at", table_name="alerts")
    op.drop_table("alerts")
    op.drop_index("ix_journey_segments_flight_id", table_name="journey_segments")
    op.drop_table("journey_segments")
    op.drop_index("ix_journeys_user_created_at", table_name="journeys")
    op.drop_table("journeys")
    op.drop_index("ix_flight_snapshots_content_hash", table_name="flight_snapshots")
    op.drop_index("ix_flight_snapshots_flight_fetched_at", table_name="flight_snapshots")
    op.drop_table("flight_snapshots")
    op.drop_index("ix_disruption_events_flight_occurred", table_name="disruption_events")
    op.drop_table("disruption_events")
    op.drop_index("ix_flights_route_departure", table_name="flights")
    op.drop_index("ix_flights_departure_at", table_name="flights")
    op.drop_table("flights")
    op.drop_table("users")
    op.drop_table("airlines")
    op.drop_index("ix_airports_city_country", table_name="airports")
    op.drop_table("airports")
    message_role_type.drop(op.get_bind(), checkfirst=True)
    flight_status_type.drop(op.get_bind(), checkfirst=True)
    data_source_type.drop(op.get_bind(), checkfirst=True)
