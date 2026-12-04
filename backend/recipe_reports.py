"""Capture recipe issue reports and close them with an in-app result."""
import hashlib
import json
import math
from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Query, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, load_only

from admin_accounts import require_admin
from auth import get_current_user
from csrf import verify_same_origin
from database.db import get_db
from database.models import BaseRecipeRevision, GenerateHistory, RecipeReport, User
from notification_repository import record_report_notification

router = APIRouter()
admin = APIRouter(prefix="/api/admin/recipe-reports", dependencies=[Depends(require_admin)])
Source = Literal["base_recipe", "generated_recipe"]
ReportStatus = Literal["received", "reviewing", "closed"]
Outcome = Literal["fixed", "escalated", "no_issue"]
Identifier = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]
ReportId = Annotated[int, Path(ge=1, le=2_147_483_647)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300, pattern=r"^[^\x00]+$")]
Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000, pattern=r"^[^\x00]+$")]
ReviewText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000, pattern=r"^[^\x00]*$")]
Nutrient = Annotated[float, Field(strict=True, ge=0, allow_inf_nan=False)]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SnapshotNutrition(Body):
    basis: Annotated[str, StringConstraints(max_length=32, pattern=r"^[^\x00]*$")] | None = None
    calories: Nutrient | None = None
    protein_g: Nutrient | None = None
    carbs_g: Nutrient | None = None
    fat_g: Nutrient | None = None
    sugar_g: Nutrient | None = None
    sodium_mg: Nutrient | None = None
    fiber_g: Nutrient | None = None
    vitamin_c_mg: Nutrient | None = None


class Snapshot(Body):
    name: Name
    servings: Annotated[int, Field(strict=True, ge=1, le=1000)] | None = None
    ingredients: list[Line] = Field(default_factory=list, max_length=150)
    instructions: list[Line] = Field(default_factory=list, max_length=150)
    nutrition: SnapshotNutrition | None = None
    safety_warning: Line | None = None


class ReportCreate(Body):
    client_report_id: UUID
    source: Source
    source_id: Identifier | None = None
    source_revision: Identifier | None = None
    category: Literal["ingredients", "amount", "instructions", "nutrition", "other"]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000,
                                                   pattern=r"^[^\x00]+$")]
    displayed_snapshot: Snapshot | None = None

    @model_validator(mode="after")
    def source_is_valid(self):
        if self.source == "base_recipe" and (self.source_id is None or self.source_revision is None):
            raise ValueError("A base recipe report requires an ID and revision")
        if self.source == "generated_recipe":
            if self.source_revision is not None:
                raise ValueError("A generated recipe does not have a base revision")
            if self.source_id is None and (
                self.displayed_snapshot is None
                or not (self.displayed_snapshot.ingredients or self.displayed_snapshot.instructions)
            ):
                raise ValueError("An unsaved recipe report requires the displayed recipe")
        return self


class ReportReview(Body):
    expected_version: Identifier
    status: Literal["reviewing", "closed"]
    outcome: Outcome | None = None
    public_message: ReviewText | None = None
    internal_note: ReviewText | None = None

    @model_validator(mode="after")
    def review_is_valid(self):
        if self.status == "closed" and self.outcome is None:
            raise ValueError("Closing a report requires an outcome")
        if self.status == "reviewing" and (self.outcome is not None or self.public_message):
            raise ValueError("An outcome and user message are recorded when closing")
        return self


def _success(data):
    return {"status": "success", "data": data}


def _iso(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc).isoformat() if value else None


def _number(value):
    if type(value) not in (int, float):
        return False
    try:
        return math.isfinite(value) and value >= 0
    except OverflowError:
        return False


def _nutrition(values):
    if not isinstance(values, dict):
        return None
    cleaned = {key: values[key] for key in SnapshotNutrition.model_fields if key in values and (
        _number(values[key]) or values[key] is None
        or (key == "basis" and isinstance(values[key], str) and len(values[key]) <= 32)
    )}
    return cleaned or None


def _line(value):
    if isinstance(value, str):
        return value.strip()[:1000]
    if not isinstance(value, dict):
        return ""
    name = value.get("name") or value.get("text")
    if not isinstance(name, str):
        return ""
    amount = value.get("amount")
    unit = value.get("unit")
    note = value.get("note")
    pieces = [name]
    if _number(amount) and isinstance(unit, str):
        pieces.extend((str(amount), unit))
    if isinstance(note, str) and note.strip():
        pieces.append(note)
    return " ".join(pieces).strip()[:1000]


def _lines(values):
    if not isinstance(values, list):
        return []
    return [line for value in values[:150] if (line := _line(value))]


def _snapshot(name, ingredients, instructions, nutrition, servings, safety_warning=None):
    return {"name": name.strip()[:300] or "Recipe", "ingredients": _lines(ingredients),
            "instructions": _lines(instructions), "nutrition": _nutrition(nutrition),
            "servings": servings if type(servings) is int and 1 <= servings <= 1000 else None,
            "safety_warning": _line(safety_warning) or None}


def _base_snapshot(data):
    view = data.get("public_recipe")
    if not isinstance(view, dict):
        view = data
    ingredients = view.get("ingredients")
    if view is data and isinstance(ingredients, list):
        links = {link.get("position"): link for link in data.get("ingredient_links", []) if isinstance(link, dict)}
        ingredients = [
            {**links[position], "name": name} if position in links and isinstance(name, str) else name
            for position, name in enumerate(ingredients)
        ]
    # Materialized base-recipe nutrition is legacy seed data unless a rendered view was stored.
    return _snapshot(view.get("name") or "Recipe", ingredients, view.get("instructions"),
                     view.get("nutrition") if view is not data else None, view.get("servings"),
                     view.get("safety_warning"))


def _resolve_snapshot(db, user_id, body, displayed):
    if body.source == "base_recipe":
        revision = db.get(BaseRecipeRevision, (body.source_id, body.source_revision))
        if revision is None:
            raise HTTPException(404, detail={"code": "report_source_unavailable"})
        return _base_snapshot(revision.data), "base_revision"
    if body.source_id is None:
        return displayed, "user_snapshot"
    history = db.scalar(select(GenerateHistory).where(
        GenerateHistory.id == body.source_id, GenerateHistory.user_id == user_id,
        GenerateHistory.source == "generated",
    ))
    if history is None:
        raise HTTPException(404, detail={"code": "report_source_unavailable"})
    data = history.recipe_data or {}
    snapshot = _snapshot(history.recipe_name, data.get("adjusted_ingredients") or history.adjusted_ingredients,
                         data.get("instructions") or history.instructions,
                         data.get("nutrition") or history.nutrition, data.get("servings"), data.get("safety_warning"))
    return snapshot, "generated_history"


def _find_request(db, user_id, client_id):
    return db.scalar(select(RecipeReport).where(
        RecipeReport.reporter_id == user_id, RecipeReport.client_report_id == client_id
    ))


def _replay(existing, digest, response):
    if existing.request_digest != digest:
        raise HTTPException(409, detail={"code": "report_request_changed"})
    response.status_code = 200
    return _success({"id": existing.id, "recipe_name": existing.recipe_name})


@router.post("/api/recipe-reports", status_code=201, dependencies=[Depends(verify_same_origin)])
def submit_report(body: ReportCreate, response: Response,
                  expected_user_id: Annotated[int, Header(alias="X-Homemade-Account", ge=1, le=2_147_483_647)],
                  user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    user_id = user.id
    if expected_user_id != user_id:
        raise HTTPException(409, detail={"code": "report_account_changed"})
    client_id = str(body.client_report_id)
    serialized = body.model_dump(mode="json", exclude={"client_report_id"})
    digest = hashlib.sha256(json.dumps(serialized, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    response.headers["Cache-Control"] = "no-store"
    existing = _find_request(db, user_id, client_id)
    if existing is not None:
        return _replay(existing, digest, response)

    displayed = body.displayed_snapshot.model_dump(exclude_none=True) if body.displayed_snapshot is not None else None
    snapshot, origin = _resolve_snapshot(db, user_id, body, displayed)
    report = RecipeReport(
        reporter_id=user_id, client_report_id=client_id, request_digest=digest, source=body.source,
        source_id=body.source_id, source_revision=body.source_revision, recipe_name=snapshot["name"],
        snapshot_origin=origin, recipe_snapshot=snapshot,
        displayed_snapshot=displayed if origin != "user_snapshot" else None,
        category=body.category, description=body.description,
    )
    db.add(report)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_request(db, user_id, client_id)
        if existing is not None:
            return _replay(existing, digest, response)
        raise
    return _success({"id": report.id, "recipe_name": report.recipe_name})


def _summary(row):
    return {"id": row.id, "recipe_name": row.recipe_name, "source": row.source,
            "category": row.category, "status": row.status, "outcome": row.outcome,
            "version": row.version, "created_at": _iso(row.created_at)}


def _detail(db, row):
    reporter = db.get(User, row.reporter_id)
    author = {"id": reporter.id, "display_name": reporter.display_name, "email": reporter.email}
    return {**_summary(row), "reporter": author, "description": row.description,
            "source_id": row.source_id, "source_revision": row.source_revision,
            "snapshot_origin": row.snapshot_origin, "recipe_snapshot": row.recipe_snapshot,
            "displayed_snapshot": row.displayed_snapshot, "reviewed_at": _iso(row.reviewed_at),
            "reviewer_id": row.reviewer_id, "public_message": row.public_message, "internal_note": row.internal_note}


@admin.get("")
def report_queue(status: ReportStatus | None = None, source: Source | None = None,
                 before_id: int | None = Query(None, ge=1, le=2_147_483_647),
                 limit: int = Query(25, ge=1, le=100), db: Session = Depends(get_db)):
    query = select(RecipeReport).options(load_only(
        RecipeReport.id, RecipeReport.recipe_name, RecipeReport.source, RecipeReport.category,
        RecipeReport.status, RecipeReport.outcome, RecipeReport.version, RecipeReport.created_at,
    ))
    if status is not None:
        query = query.where(RecipeReport.status == status)
    if source is not None:
        query = query.where(RecipeReport.source == source)
    if before_id is not None:
        query = query.where(RecipeReport.id < before_id)
    results = db.scalars(query.order_by(RecipeReport.id.desc()).limit(limit + 1)).all()
    return _success({"items": [_summary(row) for row in results[:limit]],
                     "next_before_id": results[limit - 1].id if len(results) > limit else None})


@admin.get("/{report_id}")
def read_report(report_id: ReportId, db: Session = Depends(get_db)):
    row = db.get(RecipeReport, report_id)
    if row is None:
        raise HTTPException(404, detail={"code": "report_not_found"})
    return _success(_detail(db, row))


@admin.patch("/{report_id}/review", dependencies=[Depends(verify_same_origin)])
def review_report(report_id: ReportId, change: ReportReview, reviewer: User = Depends(require_admin),
                  db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    try:
        row = db.execute(
            update(RecipeReport).where(
                RecipeReport.id == report_id, RecipeReport.status.in_(("received", "reviewing")),
                RecipeReport.version == change.expected_version,
            ).values(
                status=change.status, outcome=change.outcome, public_message=change.public_message or None,
                internal_note=change.internal_note or None, reviewer_id=reviewer.id, reviewed_at=now,
                version=RecipeReport.version + 1,
            ).returning(RecipeReport)
        ).scalar_one_or_none()
        if row is None:
            if db.get(RecipeReport, report_id) is None:
                raise HTTPException(404, detail={"code": "report_not_found"})
            raise HTTPException(409, detail={"code": "report_changed"})
        if row.status == "closed":
            record_report_notification(db, user_id=row.reporter_id, report_id=row.id, name=row.recipe_name,
                                       outcome=row.outcome, message=row.public_message, created_at=now)
        payload = _detail(db, row)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _success(payload)


router.include_router(admin)
