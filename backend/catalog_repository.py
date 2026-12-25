"""Shared readers for the ingredient catalog and published base menus."""
from collections import Counter, defaultdict
from unicodedata import normalize

from fastapi import HTTPException
from sqlalchemy import select

from database.models import (
    BaseRecipe, BaseRecipeIngredientLink, CatalogIngredient, CatalogIngredientName,
    IngredientNutrition, RecipeIngredientImage,
)
from image_urls import public_image_url
from nutrition.calculator import compute_catalog_nutrition, compute_quantities_nutrition
from nutrition.lookup import nutrition_matches_by_id

FALLBACK_IMAGE = "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=150"


def catalog_key(value):
    return " ".join(normalize("NFKC", value).casefold().split())


def lock_catalog_entry(db, ingredient_id):
    if ingredient_id is None:
        return None
    return db.get(CatalogIngredient, ingredient_id, with_for_update={"read": True}, populate_existing=True)


def require_active_catalog_link(ingredient_id, entry):
    if ingredient_id is not None and (entry is None or entry.status != "active"):
        raise HTTPException(409, detail={"code": "catalog_ingredient_unavailable"})


def matching_catalog_ids(term):
    return select(CatalogIngredientName.ingredient_id).where(
        CatalogIngredientName.normalized_name.contains(catalog_key(term), autoescape=True)
    )


def catalog_entries(db, term, *, active_only=False, ingredient_id=None):
    query = select(CatalogIngredient)
    if ingredient_id is not None:
        query = query.where(CatalogIngredient.id == ingredient_id)
    elif term.strip():
        query = query.where(CatalogIngredient.id.in_(matching_catalog_ids(term)))
    if active_only:
        query = query.where(CatalogIngredient.status == "active")
    return db.scalars(query.order_by(CatalogIngredient.name, CatalogIngredient.id).limit(100)).all()


def catalog_names_by_id(db, ids):
    names = defaultdict(list)
    if ids:
        query = (select(CatalogIngredientName.ingredient_id, CatalogIngredientName.name)
                 .where(CatalogIngredientName.ingredient_id.in_(ids)).order_by(CatalogIngredientName.name))
        for ingredient_id, name in db.execute(query):
            names[ingredient_id].append(name)
    return names


def recipe_title_catalog_names(db):
    return db.execute(
        select(CatalogIngredientName.ingredient_id, CatalogIngredientName.name)
        .join(CatalogIngredient)
        .where(CatalogIngredient.status == "active")
    ).all()


def unique_catalog_references(db, names):
    keys = {catalog_key(name) for name in names}
    if not keys:
        return {}
    matches = defaultdict(list)
    for key, name, nutrition_id in db.execute(
        select(CatalogIngredientName.normalized_name, CatalogIngredient.name,
               CatalogIngredient.nutrition_id).join(CatalogIngredient)
        .where(CatalogIngredientName.normalized_name.in_(keys), CatalogIngredient.status != "inactive")
    ):
        matches[key].append((name, nutrition_id))
    return {key: entries[0] for key, entries in matches.items() if len(entries) == 1}


def nutrition_payload(row):
    if row is None:
        return None
    return {"id": row.id, "name": row.ingredient_name, "basis": row.unit_basis, "source": row.source,
            "source_ref": row.source_ref, "calories": row.calories, "protein_g": row.protein_g,
            "carbs_g": row.carbs_g, "fat_g": row.fat_g}


def catalog_payloads(db, entries, *, admin=False, include_nutrition=False):
    names = catalog_names_by_id(db, [row.id for row in entries])
    nutrition = {}
    if (admin or include_nutrition) and entries:
        ids = {row.nutrition_id for row in entries if row.nutrition_id is not None}
        nutrition = {row.id: nutrition_payload(row) for row in db.scalars(
            select(IngredientNutrition).where(IngredientNutrition.id.in_(ids))
        )}
    items = []
    for row in entries:
        item = {"id": row.id, "name": row.name, "image": public_image_url(row.image), "category": row.category,
                "aliases": [name for name in names[row.id] if catalog_key(name) != catalog_key(row.name)],
                "units": row.units}
        if admin:
            item.update(status=row.status, version=row.version, source_ref=row.source_ref,
                        nutrition_id=row.nutrition_id, nutrition=nutrition.get(row.nutrition_id))
        elif include_nutrition:
            reference = nutrition.get(row.nutrition_id)
            item["nutrition"] = {key: value for key, value in reference.items() if key not in {"id", "name"}} if reference else None
        items.append(item)
    return items


def menu_links(db, recipe_id):
    return list(db.scalars(select(BaseRecipeIngredientLink)
                           .where(BaseRecipeIngredientLink.base_recipe_id == recipe_id)
                           .order_by(BaseRecipeIngredientLink.position)))


def links_payload(row):
    return {"row_id": row.id, "position": row.position, "original_name": row.original_name,
            "catalog_ingredient_id": row.catalog_ingredient_id, "amount": row.amount,
            "unit": row.unit, "note": row.note}


def recipe_snapshot(recipe, links):
    return {
        "id": recipe.id, "name": recipe.name, "short_description": recipe.short_description,
        "status": recipe.status, "revision": recipe.revision, "seed_key": recipe.seed_key,
        "image": recipe.image, "ratings": recipe.ratings, "review": recipe.review,
        "tags": recipe.tags, "servings": recipe.servings, "instructions": recipe.instructions,
        "servings_basis": recipe.servings_basis, "servings_evidence": recipe.servings_evidence,
        "source_ref": recipe.source_ref, "ingredients": recipe.ingredients,
        "ingredient_quantities": recipe.ingredient_quantities, "ingredient_links": [links_payload(row) for row in links],
        "nutrition": recipe.nutrition, "total_time_min_minutes": recipe.total_time_min_minutes,
        "total_time_max_minutes": recipe.total_time_max_minutes,
    }


def _recipe_nutrition(db, recipe, links, ingredients, nutrition_by_id):
    fields = {"nutrition": None, "computed_nutrition": None, "nutrition_origin": "base_calculation",
              "nutrition_calculation_status": "unavailable", "nutrition_partially_estimated": True,
              "nutrition_calculation_reasons": ["inputs_incomplete"]}
    try:
        if any(row.catalog_ingredient_id is not None for row in links):
            result = compute_catalog_nutrition(db, links, ingredients, recipe.servings, nutrition_by_id=nutrition_by_id)
        else:
            result = compute_quantities_nutrition(db, recipe.ingredient_quantities, recipe.servings)
    except ValueError:
        return fields
    available = any(value is not None for key, value in result.nutrition.items() if key != "basis")
    fields.update(nutrition=result.nutrition if available else None,
                  computed_nutrition=result.nutrition if available else None,
                  nutrition_calculation_status=("limited" if result.partially_estimated else "calculated")
                  if available else "unavailable",
                  nutrition_partially_estimated=result.partially_estimated,
                  nutrition_calculation_reasons=result.partially_estimated_reasons)
    return fields


def read_recipe_records(db, query):
    """Read recipe fields and their positional links in the same database snapshot."""
    statement = (query.add_columns(BaseRecipeIngredientLink)
                 .outerjoin(BaseRecipeIngredientLink, BaseRecipeIngredientLink.base_recipe_id == BaseRecipe.id)
                 .order_by(BaseRecipe.id, BaseRecipeIngredientLink.position))
    records = {}
    for recipe, link in db.execute(statement):
        _, links = records.setdefault(recipe.id, (recipe, []))
        if link is not None:
            links.append(link)
    return list(records.values())


def public_recipes(db, records, *, batch_nutrition=False):
    if not records:
        return []
    rows = [link for _, links in records for link in links]
    ids = {row.catalog_ingredient_id for row in rows if row.catalog_ingredient_id is not None}
    ingredients = {row.id: row for row in db.scalars(select(CatalogIngredient).where(CatalogIngredient.id.in_(ids)))} if ids else {}
    nutrition_by_id = None
    if batch_nutrition:
        nutrition_by_id = nutrition_matches_by_id(db, {
            entry.nutrition_id for row in rows
            if row.amount is not None
            and (entry := ingredients.get(row.catalog_ingredient_id)) is not None
            and entry.nutrition_id is not None
        })
    names = catalog_names_by_id(db, ids)
    owners = Counter()
    if ids:
        normalized = {catalog_key(name) for group in names.values() for name in group}
        owners.update(db.scalars(
            select(CatalogIngredientName.normalized_name).join(CatalogIngredient)
            .where(CatalogIngredient.status != "inactive", CatalogIngredientName.normalized_name.in_(normalized))
        ))
    images = {row.name: row.image for row in db.scalars(select(RecipeIngredientImage))}
    output = []
    for recipe, links in records:
        by_position = {row.position: row for row in links}
        mapped = []
        for position, original in enumerate(recipe.ingredients or []):
            row = by_position.get(position)
            name = original if isinstance(original, str) else row.original_name if row else str(original)
            entry = ingredients.get(row.catalog_ingredient_id) if row is not None else None
            image = (entry.image if entry else None) or images.get(name.lower().strip())
            mapped.append({"name": name, "image": public_image_url(image) if image else FALLBACK_IMAGE,
                           "catalog_ingredient_id": entry.id if entry else None,
                           "catalog_name": entry.name if entry else None,
                           "catalog_status": entry.status if entry else None,
                           "catalog_category": entry.category if entry else None,
                           "catalog_names": [candidate for candidate in names[entry.id]
                                             if owners[catalog_key(candidate)] == 1] if entry else [],
                           "amount": row.amount if row else None, "unit": row.unit if row else None,
                           "note": row.note if row else None})
        output.append({
            "id": recipe.id, "name": recipe.name, "short_description": recipe.short_description,
            "ratings": recipe.ratings, "review": recipe.review,
            "estimated_total_time": {"min_minutes": recipe.total_time_min_minutes,
                                     "max_minutes": recipe.total_time_max_minutes}
            if recipe.total_time_min_minutes is not None and recipe.total_time_max_minutes is not None else None,
            "image": public_image_url(recipe.image), "tags": recipe.tags, "ingredients": mapped,
            "servings": recipe.servings, "instructions": recipe.instructions, "source_ref": recipe.source_ref,
            "servings_basis": recipe.servings_basis,
            "revision": recipe.revision, "status": recipe.status,
            "availability": "read_only" if recipe.status == "disabled" else "available",
            **_recipe_nutrition(db, recipe, links, ingredients, nutrition_by_id),
        })
    return output


def load_generation_base(db, supplied, revision):
    recipe_id = supplied.get("id")
    if recipe_id is None and revision is None:
        return supplied
    if type(recipe_id) is not int or not 1 <= recipe_id <= 2_147_483_647:
        raise HTTPException(409, detail={"code": "base_recipe_unavailable"})
    try:
        records = read_recipe_records(db, select(BaseRecipe).where(BaseRecipe.id == recipe_id))
        if not records or records[0][0].status != "published":
            raise HTTPException(409, detail={"code": "base_recipe_unavailable"})
        recipe, _ = records[0]
        if revision is not None and revision != recipe.revision:
            raise HTTPException(409, detail={"code": "base_recipe_changed"})
        return public_recipes(db, records)[0]
    finally:
        db.close()
