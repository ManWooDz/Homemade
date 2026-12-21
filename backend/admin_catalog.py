"""Admin operations for ingredient review and base-menu publication."""
from datetime import datetime, timezone
import re
from collections import defaultdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from admin_accounts import require_admin
from catalog_repository import (
    catalog_entries, catalog_key, catalog_payloads, links_payload, menu_links,
    nutrition_payload, public_recipes, recipe_snapshot,
)
from csrf import verify_same_origin
from database.db import get_db
from database.models import (
    BaseRecipe, BaseRecipeDraft, BaseRecipeIngredientLink, BaseRecipeRevision,
    CatalogIngredient, CatalogIngredientName, IngredientNutrition, User,
)
from nutrition.calculator import compute_catalog_nutrition
from nutrition.units import resolve_product_quantity

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])
mutation = [Depends(verify_same_origin)]
identifier = Annotated[int, Path(ge=1, le=2_147_483_647)]
ReferenceId = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]
Version = Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\x00]+$")]
Unit = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40, pattern=r"^[^\x00]+$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2048, pattern=r"^[^\x00]*$")]
Amount = Annotated[float, Field(strict=True, gt=0, le=100000, allow_inf_nan=False)]
IMPORTED_INGREDIENT_NOTE_PREFIX = "ข้อความต้นทาง: "


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class IngredientDetails(Body):
    name: Name
    aliases: list[Name] = Field(default_factory=list, max_length=50)
    image: Text | None = None
    category: Name
    units: list[Unit] = Field(default_factory=list, max_length=30)
    source_ref: Text | None = None
    nutrition_id: ReferenceId | None = None


class IngredientEdit(IngredientDetails):
    expected_version: Version


class IngredientStatus(Body):
    status: Literal["active", "pending_retirement", "inactive"]
    expected_version: Version


class MenuCreate(Body):
    name: Name


class MenuItem(Body):
    catalog_ingredient_id: ReferenceId | None = None
    amount: Amount | None = None
    unit: Unit | None = None
    note: Text | None = None


class MenuDraftData(Body):
    name: Name
    short_description: Text | None = None
    image: Text | None = None
    tags: list[Name] = Field(default_factory=list, max_length=30)
    servings: Annotated[int, Field(strict=True, gt=0, le=1000)] | None = None
    servings_basis: Literal["source_stated", "team_measured", "estimated_from_yield"] | None = None
    servings_evidence: Text | None = None
    instructions: list[Text] = Field(default_factory=list, max_length=150)
    source_ref: Text | None = None
    ingredients: list[MenuItem] = Field(default_factory=list, max_length=150)


class DraftChange(Body):
    expected_version: Version
    expected_revision: Version | None = None
    rebase: bool = False
    data: MenuDraftData


class MenuVersion(Body):
    expected_revision: Version


class Publish(MenuVersion):
    expected_version: Version


class ReviewedItem(MenuItem):
    row_id: ReferenceId
    catalog_ingredient_id: ReferenceId


class Review(MenuVersion):
    items: list[ReviewedItem] = Field(min_length=1, max_length=150)


def success(data):
    return {"status": "success", "data": data}


def conflict(code, **detail):
    raise HTTPException(409, detail={"code": code, **detail})


def recipe_row(db, recipe_id, *, lock=False):
    row = db.get(BaseRecipe, recipe_id, with_for_update=lock, populate_existing=lock)
    if row is None:
        raise HTTPException(404, detail="Base recipe not found")
    return row


def ingredient_row(db, ingredient_id, *, lock=False):
    row = db.get(CatalogIngredient, ingredient_id, with_for_update=lock, populate_existing=lock)
    if row is None:
        raise HTTPException(404, detail="Catalog ingredient not found")
    return row


def lock_ingredients(db, ingredient_ids):
    ids = {value for value in ingredient_ids if value is not None}
    if not ids:
        return {}
    query = (select(CatalogIngredient).where(CatalogIngredient.id.in_(ids))
             .order_by(CatalogIngredient.id).with_for_update().execution_options(populate_existing=True))
    return {row.id: row for row in db.scalars(query)}


def references(db, ingredient_id):
    return db.execute(
        select(BaseRecipe, BaseRecipeIngredientLink).join(BaseRecipeIngredientLink)
        .where(BaseRecipeIngredientLink.catalog_ingredient_id == ingredient_id)
        .order_by(BaseRecipe.name, BaseRecipe.id, BaseRecipeIngredientLink.position)
    ).all()


def reference_payload(recipe, row):
    return {"recipe_id": recipe.id, "recipe_name": recipe.name, "status": recipe.status,
            "row_id": row.id, "position": row.position, "amount": row.amount, "unit": row.unit, "note": row.note}


def unit_supported(unit, supported):
    if unit in supported:
        return True
    measurement = resolve_product_quantity(1, unit)
    return measurement is not None and any(resolve_product_quantity(1, valid) == measurement for valid in supported)


def write_ingredient(db, row, details):
    if details.nutrition_id is not None and db.get(IngredientNutrition, details.nutrition_id) is None:
        raise HTTPException(422, detail="Nutrition reference does not exist")
    names = {catalog_key(details.name): details.name}
    for alias in details.aliases:
        names.setdefault(catalog_key(alias), alias)
    if "" in names:
        raise HTTPException(422, detail="Ingredient name or alias is empty after normalization")
    if row.id is not None:
        blocked = [reference_payload(recipe, link) for recipe, link in references(db, row.id)
                   if recipe.status == "published" and link.unit and not unit_supported(link.unit, details.units)]
        if blocked:
            conflict("published_units_in_use", references=blocked)
    for field in ("name", "image", "category", "source_ref", "nutrition_id"):
        setattr(row, field, getattr(details, field))
    row.units = list(dict.fromkeys(details.units))
    db.add(row)
    db.flush()
    current = {name.normalized_name: name for name in db.scalars(
        select(CatalogIngredientName).where(CatalogIngredientName.ingredient_id == row.id)
    )}
    for key, old in current.items():
        if key not in names:
            db.delete(old)
    for key, name in names.items():
        if key in current:
            current[key].name = name
        else:
            db.add(CatalogIngredientName(ingredient_id=row.id, name=name, normalized_name=key))
    db.commit()
    return catalog_payloads(db, [row], admin=True)[0]


@router.get("/ingredients")
def list_ingredients(q: str = Query("", max_length=200, pattern=r"^[^\x00]*$"), db: Session = Depends(get_db)):
    entries = catalog_entries(db, q)
    items = catalog_payloads(db, entries, admin=True)
    pending = [row.id for row in entries if row.status == "pending_retirement"]
    counts = dict(db.execute(
        select(BaseRecipeIngredientLink.catalog_ingredient_id, func.count(func.distinct(BaseRecipe.id)))
        .join(BaseRecipe, BaseRecipe.id == BaseRecipeIngredientLink.base_recipe_id)
        .where(BaseRecipe.status == "published", BaseRecipeIngredientLink.catalog_ingredient_id.in_(pending))
        .group_by(BaseRecipeIngredientLink.catalog_ingredient_id)
    ).all()) if pending else {}
    for item in items:
        item["pending_menu_count"] = counts.get(item["id"], 0)
    return success(items)


@router.post("/ingredients", status_code=201, dependencies=mutation)
def create_ingredient(details: IngredientDetails, db: Session = Depends(get_db)):
    return success(write_ingredient(db, CatalogIngredient(), details))


@router.get("/ingredients/{ingredient_id}")
def get_ingredient(ingredient_id: identifier, db: Session = Depends(get_db)):
    return success(catalog_payloads(db, [ingredient_row(db, ingredient_id)], admin=True)[0])


@router.patch("/ingredients/{ingredient_id}", dependencies=mutation)
def edit_ingredient(ingredient_id: identifier, details: IngredientEdit, db: Session = Depends(get_db)):
    row = ingredient_row(db, ingredient_id, lock=True)
    if row.version != details.expected_version:
        conflict("catalog_ingredient_changed")
    row.version += 1
    return success(write_ingredient(db, row, details))


@router.patch("/ingredients/{ingredient_id}/status", dependencies=mutation)
def change_ingredient_status(ingredient_id: identifier, change: IngredientStatus, db: Session = Depends(get_db)):
    row = ingredient_row(db, ingredient_id, lock=True)
    if row.version != change.expected_version:
        conflict("catalog_ingredient_changed")
    if row.status == change.status:
        conflict("catalog_ingredient_changed")
    if change.status == "inactive":
        blocked = [reference_payload(recipe, link) for recipe, link in references(db, row.id)
                   if recipe.status == "published"]
        if blocked:
            conflict("published_menus_use_ingredient", references=blocked)
        if row.status != "pending_retirement":
            conflict("catalog_ingredient_not_pending")
    if row.status == "inactive" and change.status == "pending_retirement":
        conflict("catalog_ingredient_inactive")
    row.status = change.status
    row.version += 1
    db.commit()
    return success(catalog_payloads(db, [row], admin=True)[0])


@router.get("/ingredients/{ingredient_id}/references")
def ingredient_references(ingredient_id: identifier, db: Session = Depends(get_db)):
    ingredient_row(db, ingredient_id)
    return success([reference_payload(recipe, link) for recipe, link in references(db, ingredient_id)])


@router.get("/nutrition")
def search_nutrition(q: str = Query("", max_length=200, pattern=r"^[^\x00]*$"), db: Session = Depends(get_db)):
    statement = select(IngredientNutrition).order_by(IngredientNutrition.ingredient_name)
    if q.strip():
        statement = statement.where(IngredientNutrition.ingredient_name.icontains(q.strip(), autoescape=True))
    return success([nutrition_payload(row) for row in db.scalars(statement.limit(50))])


def public_admin_recipe(row):
    return {"id": row.id, "name": row.name, "status": row.status, "revision": row.revision,
            "servings": row.servings, "servings_basis": row.servings_basis}


@router.get("/base-recipes")
def list_base_recipes(q: str = Query("", max_length=200, pattern=r"^[^\x00]*$"), db: Session = Depends(get_db)):
    query = select(BaseRecipe)
    if q.strip():
        query = query.where(BaseRecipe.name.icontains(q.strip(), autoescape=True))
    recipes = db.scalars(query.order_by(BaseRecipe.name, BaseRecipe.id)).all()
    items = {row.id: {**public_admin_recipe(row), "pending_ingredients": []} for row in recipes}
    if items:
        pending = db.execute(
            select(BaseRecipeIngredientLink.base_recipe_id, CatalogIngredient.name).distinct()
            .join(CatalogIngredient, CatalogIngredient.id == BaseRecipeIngredientLink.catalog_ingredient_id)
            .where(BaseRecipeIngredientLink.base_recipe_id.in_(items), CatalogIngredient.status == "pending_retirement")
            .order_by(CatalogIngredient.name)
        )
        for recipe_id, name in pending:
            items[recipe_id]["pending_ingredients"].append(name)
    return success(list(items.values()))


@router.post("/base-recipes", status_code=201, dependencies=mutation)
def create_base_recipe(data: MenuCreate, db: Session = Depends(get_db)):
    row = BaseRecipe(name=data.name, status="draft", revision=0)
    db.add(row)
    db.commit()
    return success(public_admin_recipe(row))


def draft_entries(db, drafts):
    ids = {item.catalog_ingredient_id for data in drafts for item in data.ingredients
           if item.catalog_ingredient_id is not None}
    return {row.id: row for row in db.scalars(select(CatalogIngredient).where(CatalogIngredient.id.in_(ids)))}


@router.get("/base-recipes/readiness")
def draft_readiness(db: Session = Depends(get_db)):
    pairs = db.execute(select(BaseRecipe, BaseRecipeDraft).join(BaseRecipeDraft).order_by(BaseRecipe.id))
    drafts = [(recipe, draft, MenuDraftData.model_validate(draft.data)) for recipe, draft in pairs]
    if not drafts:
        return success([])
    entries = draft_entries(db, (data for _, _, data in drafts))
    links = defaultdict(list)
    query = (select(BaseRecipeIngredientLink).join(BaseRecipeDraft,
             BaseRecipeDraft.base_recipe_id == BaseRecipeIngredientLink.base_recipe_id)
             .order_by(BaseRecipeIngredientLink.base_recipe_id, BaseRecipeIngredientLink.position))
    for row in db.scalars(query):
        links[row.base_recipe_id].append(row)
    return success([readiness(recipe, draft, data, entries, links[recipe.id]) for recipe, draft, data in drafts])


@router.get("/base-recipes/{recipe_id}")
def get_base_recipe(recipe_id: identifier, db: Session = Depends(get_db)):
    return success(public_admin_recipe(recipe_row(db, recipe_id)))


def current_menu_data(recipe, links):
    return {
        "name": recipe.name, "short_description": recipe.short_description, "image": recipe.image,
        "tags": recipe.tags or [], "servings": recipe.servings, "instructions": recipe.instructions or [],
        "servings_basis": recipe.servings_basis, "servings_evidence": recipe.servings_evidence,
        "source_ref": recipe.source_ref, "ingredients": [
            {key: getattr(row, key) for key in ("catalog_ingredient_id", "amount", "unit", "note")} for row in links
        ],
    }


def draft_payload(db, recipe):
    draft = db.get(BaseRecipeDraft, recipe.id)
    links = menu_links(db, recipe.id)
    if draft is None:
        return {"version": 0, "saved": False, "base_revision": recipe.revision, "stale": False,
                "data": current_menu_data(recipe, links)}
    data = MenuDraftData.model_validate(draft.data)
    entries = draft_entries(db, [data])
    check = readiness(recipe, draft, data, entries, links)
    preview = None
    # Never fall back to matching free text for unresolved draft rows.
    if data.servings and data.ingredients and not check["rows"] and check["state"] != "stale":
        result = compute_catalog_nutrition(db, data.ingredients, entries, data.servings)
        preview = {"nutrition": result.nutrition, "reasons": result.partially_estimated_reasons}
    return {"version": draft.version, "data": draft.data, "saved": True, "readiness": check, "preview": preview,
            "base_revision": draft.base_revision, "stale": draft.base_revision != recipe.revision}


@router.get("/base-recipes/{recipe_id}/draft")
def read_draft(recipe_id: identifier, db: Session = Depends(get_db)):
    return success(draft_payload(db, recipe_row(db, recipe_id)))


@router.put("/base-recipes/{recipe_id}/draft", dependencies=mutation)
def save_draft(recipe_id: identifier, change: DraftChange, db: Session = Depends(get_db)):
    recipe = recipe_row(db, recipe_id, lock=True)
    draft = db.get(BaseRecipeDraft, recipe_id, populate_existing=True)
    version = draft.version if draft is not None else 0
    if version != change.expected_version:
        conflict("base_recipe_draft_changed")
    if change.expected_revision is not None and change.expected_revision != recipe.revision:
        conflict("base_recipe_changed")
    if draft is not None and draft.base_revision != recipe.revision and not (
        change.rebase and change.expected_revision == recipe.revision
    ):
        conflict("base_recipe_draft_stale")
    data = change.data.model_dump()
    serving_fields = ("servings_basis", "servings_evidence")
    if not change.data.model_fields_set.intersection(serving_fields):
        previous = draft.data if draft is not None else {
            "servings": recipe.servings,
            "servings_basis": recipe.servings_basis,
            "servings_evidence": recipe.servings_evidence,
        }
        if data["servings"] == previous.get("servings"):
            data.update({key: previous.get(key) for key in serving_fields})
    if draft is None:
        draft = BaseRecipeDraft(base_recipe_id=recipe_id, version=1, base_revision=recipe.revision, data=data)
        db.add(draft)
    else:
        draft.version += 1
        draft.base_revision = recipe.revision
        draft.data = data
    if recipe.status == "draft":
        recipe.name = change.data.name
    db.commit()
    return success(draft_payload(db, recipe))


def link_issues(item, entry):
    if item.note and item.note.startswith(IMPORTED_INGREDIENT_NOTE_PREFIX):
        yield "imported_ingredient_needs_review"
    if item.amount is None and not item.note:
        yield "missing_quantity"
    if item.amount is not None and (not item.unit or (entry and not unit_supported(item.unit, entry.units))):
        yield "unsupported_ingredient_unit"
    if item.amount is None and item.unit is not None:
        yield "unit_without_amount"


def validate_link(item, entry):
    issue = next(link_issues(item, entry), None)
    if issue == "imported_ingredient_needs_review":
        raise HTTPException(422, detail={"code": "imported_ingredient_needs_review"})
    if issue == "missing_quantity":
        raise HTTPException(422, detail="Provide an amount and unit or a note such as to taste")
    if issue == "unsupported_ingredient_unit":
        conflict("unsupported_ingredient_unit", ingredient_id=entry.id)
    if issue == "unit_without_amount":
        raise HTTPException(422, detail="A unit requires an amount")


def required_fields(recipe, data):
    fields = [key for key in ("servings", "source_ref", "ingredients") if not getattr(data, key)]
    if not any(data.instructions):
        fields.append("instructions")
    needs_evidence = (recipe.revision == 0 or data.servings != recipe.servings
                      or recipe.servings_basis is not None or data.servings_basis is not None
                      or bool(data.servings_evidence))
    if needs_evidence and not (data.servings_basis and data.servings_evidence):
        fields.append("servings_evidence")
    return fields


def can_use_entry(recipe, existing, position, entry):
    if entry is None:
        return False
    return entry.status == "active" or (
        entry.status == "pending_retirement" and recipe.status == "published" and position < len(existing)
        and existing[position].catalog_ingredient_id == entry.id
    )


def readiness(recipe, draft, data, entries, existing):
    fields = required_fields(recipe, data)
    rows = defaultdict(list)
    counts = dict(total=len(data.ingredients), linked=0, measured=0, notes=0, imported=0)
    for position, item in enumerate(data.ingredients):
        entry = entries.get(item.catalog_ingredient_id)
        if not can_use_entry(recipe, existing, position, entry):
            rows["catalog_ingredient_unavailable"].append(position + 1)
        issues = list(link_issues(item, entry))
        for issue in issues:
            rows[issue].append(position + 1)
        counts["linked"] += int(entry is not None)
        counts["measured"] += int(item.amount is not None and bool(item.unit))
        counts["imported"] += int("imported_ingredient_needs_review" in issues)
        counts["notes"] += int(item.amount is None and bool(item.note) and not issues)

    state = "blocked" if fields or rows else "ready"
    if draft.base_revision != recipe.revision:
        state = "stale"
    elif recipe.status == "published":
        normalized = data.model_dump()
        normalized["instructions"] = [line for line in data.instructions if line]
        if normalized == current_menu_data(recipe, existing):
            state = "published"
    return {"id": recipe.id, "name": data.name, "revision": recipe.revision, "version": draft.version,
            "state": state, "fields": fields, "rows": rows, "counts": counts, "servings": data.servings}


def save_published_revision(db, recipe):
    db.flush()
    db.add(BaseRecipeRevision(base_recipe_id=recipe.id, revision=recipe.revision,
                              data=recipe_snapshot(recipe, menu_links(db, recipe.id))))


def apply_link(row, entry, item, actor, now):
    row.catalog_ingredient_id = entry.id
    row.amount = item.amount
    row.unit = item.unit
    row.note = item.note
    row.confirmed_by_id = actor.id
    row.confirmed_at = now


@router.post("/base-recipes/{recipe_id}/publish", dependencies=mutation)
def publish_menu(recipe_id: identifier, change: Publish, actor: User = Depends(require_admin),
                 db: Session = Depends(get_db)):
    recipe_row(db, recipe_id)
    draft = db.get(BaseRecipeDraft, recipe_id)
    if draft is None:
        raise HTTPException(422, detail="Save the draft before publishing")
    draft_data = draft.data
    data = MenuDraftData.model_validate(draft_data)
    ids = [item.catalog_ingredient_id for item in data.ingredients]
    entries = lock_ingredients(db, ids + [link.catalog_ingredient_id for link in menu_links(db, recipe_id)])
    recipe = recipe_row(db, recipe_id, lock=True)
    draft = db.get(BaseRecipeDraft, recipe_id, populate_existing=True)
    if draft is None or draft.version != change.expected_version or recipe.revision != change.expected_revision:
        conflict("base_recipe_changed")
    if draft.base_revision != recipe.revision:
        conflict("base_recipe_draft_stale")
    # Confirm the locked draft is the same one whose ingredient IDs were locked.
    if draft.data != draft_data:
        conflict("base_recipe_draft_changed")
    missing = required_fields(recipe, data)
    if any(field != "servings_evidence" for field in missing):
        raise HTTPException(422, detail="Servings, ingredient rows, cooking steps and a source are required")
    if "servings_evidence" in missing:
        raise HTTPException(422, detail={"code": "servings_evidence_required"})
    existing = menu_links(db, recipe_id)
    for position, item in enumerate(data.ingredients):
        entry = entries.get(item.catalog_ingredient_id)
        if not can_use_entry(recipe, existing, position, entry):
            conflict("catalog_ingredient_unavailable", position=position)
        validate_link(item, entry)
    for field in ("name", "short_description", "image", "tags", "servings", "servings_basis",
                  "servings_evidence", "source_ref"):
        setattr(recipe, field, getattr(data, field))
    recipe.instructions = [instruction for instruction in data.instructions if instruction]
    recipe.ingredients = [entries[identity].name for identity in ids]
    # Preserve explicit gram input for consumers outside the catalog nutrition reader.
    recipe.ingredient_quantities = [
        {"name": entries[item.catalog_ingredient_id].name, "quantity_g": amount[0]}
        for item in data.ingredients
        if (amount := resolve_product_quantity(item.amount, item.unit)) is not None and amount[1] == "g"
    ]
    recipe.status = "published"
    recipe.revision += 1
    now = datetime.now(timezone.utc)
    for position, item in enumerate(data.ingredients):
        entry = entries[item.catalog_ingredient_id]
        if position < len(existing):
            link = existing[position]
            link.original_name = entry.name
        else:
            link = BaseRecipeIngredientLink(base_recipe_id=recipe_id, position=position, original_name=entry.name)
            db.add(link)
        apply_link(link, entry, item, actor, now)
    for link in existing[len(data.ingredients):]:
        db.delete(link)
    # Keep the draft version monotonic across successive publishes.
    draft.version += 1
    draft.base_revision = recipe.revision
    save_published_revision(db, recipe)
    db.commit()
    return success(public_admin_recipe(recipe))


@router.post("/base-recipes/{recipe_id}/disable", dependencies=mutation)
def disable_menu(recipe_id: identifier, change: MenuVersion, db: Session = Depends(get_db)):
    lock_ingredients(db, [link.catalog_ingredient_id for link in menu_links(db, recipe_id)])
    recipe = recipe_row(db, recipe_id, lock=True)
    if recipe.revision != change.expected_revision or recipe.status != "published":
        conflict("base_recipe_changed")
    recipe.status = "disabled"
    recipe.revision += 1
    rows = menu_links(db, recipe_id)
    snapshot = recipe_snapshot(recipe, rows)
    snapshot["public_recipe"] = public_recipes(db, [(recipe, rows)])[0]
    db.add(BaseRecipeRevision(base_recipe_id=recipe.id, revision=recipe.revision, data=snapshot))
    db.commit()
    return success(public_admin_recipe(recipe))


@router.get("/base-recipes/{recipe_id}/ingredient-links")
def read_links(recipe_id: identifier, db: Session = Depends(get_db)):
    recipe = recipe_row(db, recipe_id)
    rows = menu_links(db, recipe_id)
    linked = {row.catalog_ingredient_id for row in rows if row.catalog_ingredient_id is not None}
    current = db.scalars(select(CatalogIngredient).where(CatalogIngredient.id.in_(linked))).all() if linked else []
    selected = {item["id"]: item for item in catalog_payloads(db, current, admin=True)}
    items = []
    for row in rows:
        term = re.sub(r"(?:\s*(?:\(?ตามชอบ\)?|เล็กน้อย|นิดหน่อย))+\s*$", "", row.original_name).strip()
        matches = catalog_entries(db, term, active_only=True) if term else []
        suggestions = catalog_payloads(db, matches, admin=True)
        key = catalog_key(term)
        suggestions.sort(key=lambda item: key not in {catalog_key(name) for name in [item["name"], *item["aliases"]]})
        items.append({**links_payload(row), "catalog_ingredient": selected.get(row.catalog_ingredient_id),
                      "suggestions": suggestions[:8]})
    return success({"revision": recipe.revision, "items": items, "instructions": recipe.instructions,
                    "ingredient_quantities": recipe.ingredient_quantities})


@router.post("/base-recipes/{recipe_id}/ingredient-links/review", dependencies=mutation)
def review_ingredients(recipe_id: identifier, changes: Review, actor: User = Depends(require_admin),
                       db: Session = Depends(get_db)):
    ids = [item.row_id for item in changes.items]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, detail="Each row may only be reviewed once")
    previous = {link.id: link for link in menu_links(db, recipe_id)}
    entries = lock_ingredients(db, [item.catalog_ingredient_id for item in changes.items]
                               + [previous[key].catalog_ingredient_id for key in ids if key in previous])
    recipe = recipe_row(db, recipe_id, lock=True)
    if recipe.revision != changes.expected_revision:
        conflict("base_recipe_changed")
    if recipe.status != "published":
        conflict("base_recipe_unavailable")
    if any(key not in previous for key in ids):
        raise HTTPException(404, detail="Base recipe ingredient row not found")
    now = datetime.now(timezone.utc)
    names = list(recipe.ingredients)
    for item in changes.items:
        row = previous[item.row_id]
        entry = entries.get(item.catalog_ingredient_id)
        if entry is None or (entry.status != "active" and row.catalog_ingredient_id != entry.id):
            conflict("catalog_ingredient_unavailable", row_id=row.id)
        item = item.model_copy(update={key: getattr(row, key) for key in ("amount", "unit", "note")
                                      if key not in item.model_fields_set})
        # Unclear legacy amounts may be reviewed without inventing a quantity.
        if item.amount is not None or item.unit is not None or item.note:
            validate_link(item, entry)
        apply_link(row, entry, item, actor, now)
        names[row.position] = entry.name
    recipe.ingredients = names
    recipe.revision += 1
    save_published_revision(db, recipe)
    db.commit()
    return success(public_admin_recipe(recipe))
