"""
models.py — SQLAlchemy ORM models for User, Evaluation, Connector, ConnectorEvalResult.
"""
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    evaluations: Mapped[list["Evaluation"]] = relationship(
        "Evaluation", back_populates="user", cascade="all, delete-orphan"
    )


class Evaluation(Base):
    __tablename__ = "evaluations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    dataset_filename: Mapped[str | None] = mapped_column(String(255))
    model_filename: Mapped[str | None] = mapped_column(String(255))
    task_type: Mapped[str] = mapped_column(String(50), default="binary")
    target_column: Mapped[str | None] = mapped_column(String(255))
    sensitive_column: Mapped[str | None] = mapped_column(String(255))
    positive_label: Mapped[str | None] = mapped_column(String(255))
    privileged_value_stored: Mapped[str | None] = mapped_column(String(255))
    # Workflow state
    status: Mapped[str] = mapped_column(String(20), default="analyzed")
    # analysis_result is NULL until status='analyzed'
    results_metadata: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    # Mitigation: 0=not done, 1=done, -1=unavailable
    mitigation_status: Mapped[int] = mapped_column(Integer, default=0)
    mitigated_model_base64: Mapped[str | None] = mapped_column(Text)
    # Connector evaluations: NULL for file-upload flow, set for API connector flow
    connector_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("connectors.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    user: Mapped["User"] = relationship("User", back_populates="evaluations")


# ---------------------------------------------------------------------------
# Connector — one row per registered external ML API endpoint
# ---------------------------------------------------------------------------

class Connector(Base):
    __tablename__ = "connectors"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    provider_name: Mapped[str] = mapped_column(String(255), nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(255))
    # Config stored as JSONB blobs matching connector_schemas.py
    transport: Mapped[dict] = mapped_column(JSONB, nullable=False)
    auth_config: Mapped[dict] = mapped_column(JSONB, nullable=False)
    model_type: Mapped[str | None] = mapped_column(String(50))
    request_config: Mapped[dict | None] = mapped_column(JSONB)
    response_config: Mapped[dict | None] = mapped_column(JSONB)
    rate_limit_rpm: Mapped[int] = mapped_column(Integer, default=60)
    max_batch_size: Mapped[int] = mapped_column(Integer, default=1)
    sample_request: Mapped[dict | None] = mapped_column(JSONB)
    sample_response: Mapped[dict | None] = mapped_column(JSONB)
    nlp_config: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    user: Mapped["User"] = relationship("User")
    eval_results: Mapped[list["ConnectorEvalResult"]] = relationship(
        "ConnectorEvalResult", back_populates="connector", cascade="all, delete-orphan"
    )


# ---------------------------------------------------------------------------
# ConnectorEvalResult — one row per API call made during a connector run
# ---------------------------------------------------------------------------

class ConnectorEvalResult(Base):
    __tablename__ = "connector_eval_results"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    connector_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("connectors.id", ondelete="SET NULL"), nullable=True
    )
    evaluation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("evaluations.id", ondelete="CASCADE"), nullable=False
    )
    input_id: Mapped[str | None] = mapped_column(String(100))
    input_value: Mapped[str | None] = mapped_column(Text)
    raw_response: Mapped[dict | None] = mapped_column(JSONB)
    output: Mapped[str | None] = mapped_column(Text)
    score: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(30), default="ok")  # ok|error|timeout|network_error
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    error_code: Mapped[int | None] = mapped_column(Integer)
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    connector: Mapped["Connector"] = relationship("Connector", back_populates="eval_results")
