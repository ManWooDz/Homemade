from sqlalchemy import delete, select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from catalog_repository import public_recipes, read_recipe_records
from database.models import BaseRecipe, BaseRecipeFavorite, BaseRecipeRevision
from notification_repository import public_notification, record_save_notification, withdraw_favorite_notifications


def list_base_favorite_ids(db: Session, user_id: int) -> list[int]:
    stmt = (
        select(BaseRecipeFavorite.base_recipe_id)
        .where(BaseRecipeFavorite.user_id == user_id)
        .order_by(BaseRecipeFavorite.id.asc())
    )
    return list(db.execute(stmt).scalars().all())


def list_base_favorite_recipes(db: Session, user_id: int, *, recipe_id: int | None = None) -> list[dict]:
    query = (
        select(BaseRecipe)
        .join(BaseRecipeFavorite)
        .where(BaseRecipeFavorite.user_id == user_id, BaseRecipe.status.in_(("published", "disabled")))
        .order_by(BaseRecipeFavorite.id)
    )
    if recipe_id is not None:
        query = query.where(BaseRecipe.id == recipe_id)
    records = read_recipe_records(db, query)

    disabled_revisions = [(row.id, row.revision) for row, _ in records if row.status == "disabled"]
    by_id = {}
    if disabled_revisions:
        revision_key = tuple_(BaseRecipeRevision.base_recipe_id, BaseRecipeRevision.revision)
        revisions = db.scalars(select(BaseRecipeRevision).where(revision_key.in_(disabled_revisions)))
        for revision in revisions:
            snapshot = revision.data.get("public_recipe")
            if isinstance(snapshot, dict):
                by_id[revision.base_recipe_id] = {**snapshot, "availability": "read_only"}

    remaining = [(row, links) for row, links in records if row.id not in by_id]
    by_id.update((recipe["id"], recipe) for recipe in public_recipes(db, remaining))
    return [by_id[row.id] for row, _ in records]


def set_base_favorite(db: Session, *, user_id: int, base_recipe_id: int, favorite: bool, notifications=None) -> bool:
    """Returns False when the recipe cannot receive a new favorite."""
    # Lock the recipe for both operations so the membership and notice follow the same order.
    recipe = db.get(BaseRecipe, base_recipe_id, with_for_update=True, populate_existing=True)
    if not favorite:
        db.execute(
            delete(BaseRecipeFavorite).where(
                BaseRecipeFavorite.user_id == user_id,
                BaseRecipeFavorite.base_recipe_id == base_recipe_id,
            )
        )
        withdraw_favorite_notifications(db, user_id, "base_recipe", base_recipe_id)
        db.commit()
        return True
    if recipe is None or recipe.status != "published":
        return False
    existing = db.execute(
        select(BaseRecipeFavorite).where(
            BaseRecipeFavorite.user_id == user_id,
            BaseRecipeFavorite.base_recipe_id == base_recipe_id,
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(BaseRecipeFavorite(user_id=user_id, base_recipe_id=base_recipe_id))
        try:
            notice = record_save_notification(db, user_id=user_id, kind="recipe_favorite_added",
                target_type="base_recipe", target_id=base_recipe_id, name=recipe.name)
            db.commit()
        except IntegrityError:
            # Concurrent insert of the same (user, recipe) pair: already present.
            db.rollback()
            if db.scalar(select(BaseRecipeFavorite.id).where(BaseRecipeFavorite.user_id == user_id, BaseRecipeFavorite.base_recipe_id == base_recipe_id)) is None:
                raise
        except Exception:
            db.rollback()
            raise
        else:
            if notifications is not None and notice is not None:
                notifications.append(public_notification(notice))
    return True
