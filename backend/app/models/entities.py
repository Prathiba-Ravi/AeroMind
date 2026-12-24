from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    event,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ENUM, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import DataSource, FlightStatus, MessageRole, RiskLevel


def utc_now() -> datetime:
    return datetime.now(UTC)


class IdMixin:
    id: Mapped[UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid4)


class CreatedAtMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        server_default=func.now(),
        nullable=False,
    )


class User(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "users"

    external_auth_id: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    email: Mapped[str | None] = mapped_column(String(320), unique=True)

    journeys: Mapped[list[Journey]] = relationship(back_populates="user")
    alerts: Mapped[list[Alert]] = relationship(back_populates="user")
    chat_messages: Mapped[list[ChatMessage]] = relationship(back_populates="user")


class Airport(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "airports"
    __table_args__ = (
        CheckConstraint("length(iata_code) = 3", name="ck_airports_iata_code_length"),
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_airports_latitude"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_airports_longitude"),
        Index("ix_airports_city_country", "city", "country_code"),
    )

    iata_code: Mapped[str] = mapped_column(String(3), unique=True, nullable=False)
    icao_code: Mapped[str | None] = mapped_column(String(4), unique=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    city: Mapped[str] = mapped_column(String(120), nullable=False)
    country_code: Mapped[str] = mapped_column(String(2), nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    latitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)
    longitude: Mapped[Decimal] = mapped_column(Numeric(9, 6), nullable=False)
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    departures: Mapped[list[Flight]] = relationship(
        back_populates="origin_airport",
        foreign_keys="Flight.origin_airport_id",
    )
    arrivals: Mapped[list[Flight]] = relationship(
        back_populates="destination_airport",
        foreign_keys="Flight.destination_airport_id",
    )


class Airline(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "airlines"

    code: Mapped[str] = mapped_column(String(8), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    is_fictional: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    flights: Mapped[list[Flight]] = relationship(back_populates="airline")


class Flight(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "flights"
    __table_args__ = (
        UniqueConstraint(
            "airline_id",
            "flight_number",
            "scheduled_departure_at",
            name="uq_flights_airline_number_departure",
        ),
        CheckConstraint(
            "scheduled_arrival_at > scheduled_departure_at",
            name="ck_flights_scheduled_arrival_after_departure",
        ),
        CheckConstraint(
            "origin_airport_id != destination_airport_id",
            name="ck_flights_distinct_airports",
        ),
        Index("ix_flights_departure_at", "scheduled_departure_at"),
        Index(
            "ix_flights_route_departure",
            "origin_airport_id",
            "destination_airport_id",
            "scheduled_departure_at",
        ),
    )

    airline_id: Mapped[UUID] = mapped_column(
        ForeignKey("airlines.id", ondelete="RESTRICT"), nullable=False
    )
    flight_number: Mapped[str] = mapped_column(String(16), nullable=False)
    origin_airport_id: Mapped[UUID] = mapped_column(
        ForeignKey("airports.id", ondelete="RESTRICT"), nullable=False
    )
    destination_airport_id: Mapped[UUID] = mapped_column(
        ForeignKey("airports.id", ondelete="RESTRICT"), nullable=False
    )
    scheduled_departure_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    scheduled_arrival_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[FlightStatus] = mapped_column(
        ENUM(
            FlightStatus,
            name="flight_status",
            values_callable=lambda enum: [e.value for e in enum],
        ),
        default=FlightStatus.SCHEDULED,
        nullable=False,
    )
    data_source: Mapped[DataSource] = mapped_column(
        ENUM(
            DataSource,
            name="data_source",
            values_callable=lambda enum: [e.value for e in enum],
        ),
        default=DataSource.UNAVAILABLE,
        nullable=False,
    )

    airline: Mapped[Airline] = relationship(back_populates="flights")
    origin_airport: Mapped[Airport] = relationship(
        back_populates="departures",
        foreign_keys=[origin_airport_id],
    )
    destination_airport: Mapped[Airport] = relationship(
        back_populates="arrivals",
        foreign_keys=[destination_airport_id],
    )
    snapshots: Mapped[list[FlightSnapshot]] = relationship(
        back_populates="flight",
        passive_deletes=True,
    )
    journey_segments: Mapped[list[JourneySegment]] = relationship(back_populates="flight")
    disruption_events: Mapped[list[DisruptionEvent]] = relationship(back_populates="flight")


class FlightSnapshot(IdMixin, Base):
    __tablename__ = "flight_snapshots"
    __table_args__ = (
        Index("ix_flight_snapshots_flight_fetched_at", "flight_id", "fetched_at"),
        Index("ix_flight_snapshots_content_hash", "content_hash"),
    )

    flight_id: Mapped[UUID] = mapped_column(
        ForeignKey("flights.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[FlightStatus] = mapped_column(
        ENUM(
            FlightStatus,
            name="flight_status",
            values_callable=lambda enum: [e.value for e in enum],
            create_type=False,
        ),
        nullable=False,
    )
    estimated_departure_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    estimated_arrival_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    data_source: Mapped[DataSource] = mapped_column(
        ENUM(
            DataSource,
            name="data_source",
            values_callable=lambda enum: [e.value for e in enum],
            create_type=False,
        ),
    )
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        server_default=func.now(),
        nullable=False,
    )
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)

    flight: Mapped[Flight] = relationship(back_populates="snapshots")


@event.listens_for(FlightSnapshot, "before_update")
def reject_snapshot_update(_mapper, _connection, _target) -> None:
    raise ValueError("FlightSnapshot rows are append-only")


@event.listens_for(FlightSnapshot, "before_delete")
def reject_snapshot_delete(_mapper, _connection, _target) -> None:
    raise ValueError("FlightSnapshot rows are append-only")


class Journey(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "journeys"
    __table_args__ = (Index("ix_journeys_user_created_at", "user_id", "created_at"),)

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)

    user: Mapped[User] = relationship(back_populates="journeys")
    segments: Mapped[list[JourneySegment]] = relationship(
        back_populates="journey",
        cascade="all, delete-orphan",
    )
    alerts: Mapped[list[Alert]] = relationship(back_populates="journey")
    connection_analyses: Mapped[list[ConnectionAnalysis]] = relationship(back_populates="journey")
    chat_messages: Mapped[list[ChatMessage]] = relationship(back_populates="journey")


class JourneySegment(IdMixin, Base):
    __tablename__ = "journey_segments"
    __table_args__ = (
        UniqueConstraint("journey_id", "sequence_number", name="uq_journey_segments_sequence"),
        CheckConstraint("sequence_number > 0", name="ck_journey_segments_sequence_positive"),
        Index("ix_journey_segments_flight_id", "flight_id"),
    )

    journey_id: Mapped[UUID] = mapped_column(
        ForeignKey("journeys.id", ondelete="CASCADE"), nullable=False
    )
    flight_id: Mapped[UUID] = mapped_column(
        ForeignKey("flights.id", ondelete="RESTRICT"), nullable=False
    )
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)

    journey: Mapped[Journey] = relationship(back_populates="segments")
    flight: Mapped[Flight] = relationship(back_populates="journey_segments")
    inbound_analyses: Mapped[list[ConnectionAnalysis]] = relationship(
        back_populates="inbound_segment",
        foreign_keys="ConnectionAnalysis.inbound_segment_id",
    )
    outbound_analyses: Mapped[list[ConnectionAnalysis]] = relationship(
        back_populates="outbound_segment",
        foreign_keys="ConnectionAnalysis.outbound_segment_id",
    )


class DisruptionEvent(IdMixin, Base):
    __tablename__ = "disruption_events"
    __table_args__ = (
        UniqueConstraint("dedupe_key", name="uq_disruption_events_dedupe_key"),
        Index("ix_disruption_events_flight_occurred", "flight_id", "occurred_at"),
    )

    flight_id: Mapped[UUID | None] = mapped_column(ForeignKey("flights.id", ondelete="SET NULL"))
    dedupe_key: Mapped[str] = mapped_column(String(255), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    data_source: Mapped[DataSource] = mapped_column(
        ENUM(
            DataSource,
            name="data_source",
            values_callable=lambda enum: [e.value for e in enum],
            create_type=False,
        ),
    )

    flight: Mapped[Flight | None] = relationship(back_populates="disruption_events")
    alerts: Mapped[list[Alert]] = relationship(back_populates="disruption_event")


class Alert(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "alerts"
    __table_args__ = (
        Index("ix_alerts_user_created_at", "user_id", "created_at"),
        Index("ix_alerts_user_read_at", "user_id", "read_at"),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    journey_id: Mapped[UUID | None] = mapped_column(ForeignKey("journeys.id", ondelete="SET NULL"))
    disruption_event_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("disruption_events.id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(back_populates="alerts")
    journey: Mapped[Journey | None] = relationship(back_populates="alerts")
    disruption_event: Mapped[DisruptionEvent | None] = relationship(back_populates="alerts")


class ConnectionAnalysis(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "connection_analyses"
    __table_args__ = (
        UniqueConstraint(
            "journey_id",
            "inbound_segment_id",
            "outbound_segment_id",
            name="uq_connection_analyses_segment_pair",
        ),
        CheckConstraint("minimum_minutes >= 0", name="ck_connection_minimum_nonnegative"),
        Index("ix_connection_analyses_journey_id", "journey_id"),
    )

    journey_id: Mapped[UUID] = mapped_column(
        ForeignKey("journeys.id", ondelete="CASCADE"), nullable=False
    )
    inbound_segment_id: Mapped[UUID] = mapped_column(
        ForeignKey("journey_segments.id", ondelete="CASCADE"), nullable=False
    )
    outbound_segment_id: Mapped[UUID] = mapped_column(
        ForeignKey("journey_segments.id", ondelete="CASCADE"), nullable=False
    )
    minimum_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    available_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    risk_level: Mapped[RiskLevel] = mapped_column(
        ENUM(
            RiskLevel,
            name="connection_risk_level",
            values_callable=lambda enum: [e.value for e in enum],
        ),
        nullable=False,
    )
    assessment: Mapped[str] = mapped_column(Text, nullable=False)

    journey: Mapped[Journey] = relationship(back_populates="connection_analyses")
    inbound_segment: Mapped[JourneySegment] = relationship(
        back_populates="inbound_analyses",
        foreign_keys=[inbound_segment_id],
    )
    outbound_segment: Mapped[JourneySegment] = relationship(
        back_populates="outbound_analyses",
        foreign_keys=[outbound_segment_id],
    )
    rescue_options: Mapped[list[RescueOption]] = relationship(
        back_populates="connection_analysis",
        cascade="all, delete-orphan",
    )


class RescueOption(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "rescue_options"
    __table_args__ = (Index("ix_rescue_options_analysis_id", "connection_analysis_id"),)

    connection_analysis_id: Mapped[UUID] = mapped_column(
        ForeignKey("connection_analyses.id", ondelete="CASCADE"), nullable=False
    )
    replacement_flight_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("flights.id", ondelete="SET NULL")
    )
    option_type: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    connection_analysis: Mapped[ConnectionAnalysis] = relationship(back_populates="rescue_options")
    replacement_flight: Mapped[Flight | None] = relationship()


class ChatMessage(IdMixin, CreatedAtMixin, Base):
    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint(
            "role IN ('user', 'assistant', 'system')",
            name="ck_chat_messages_role",
        ),
        Index("ix_chat_messages_user_created_at", "user_id", "created_at"),
        Index("ix_chat_messages_journey_created_at", "journey_id", "created_at"),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    journey_id: Mapped[UUID | None] = mapped_column(ForeignKey("journeys.id", ondelete="SET NULL"))
    role: Mapped[MessageRole] = mapped_column(
        ENUM(
            MessageRole,
            name="message_role",
            values_callable=lambda enum: [e.value for e in enum],
        ),
        nullable=False,
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    fact_references: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB,
        default=list,
        server_default=text("'[]'::jsonb"),
        nullable=False,
    )

    user: Mapped[User] = relationship(back_populates="chat_messages")
    journey: Mapped[Journey | None] = relationship(back_populates="chat_messages")
