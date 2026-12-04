from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.models import BaseRecipe, BaseRecipeFavorite
from notification_repository import public_notification, record_save_notification


def list_base_favorite_ids(db: Session, user_id: int) -> list[int]:
    stmt = (
        select(BaseRecipeFavorite.base_recipe_id)
        .where(BaseRecipeFavorite.user_id == user_id)
        .order_by(BaseRecipeFavorite.id.asc())
    )
    return list(db.execute(stmt).scalars().all())


def set_base_favorite(db: Session, *, user_id: int, base_recipe_id: int, favorite: bool, notifications=None) -> bool:
    """Returns False when the recipe cannot receive a new favorite."""
    if not favorite:
        # Single atomic DELETE (mirrors history_repository.set_favorite): racing
        # double-DELETEs both succeed. No recipe-existence check on removal.
        db.execute(
            delete(BaseRecipeFavorite).where(
                BaseRecipeFavorite.user_id == user_id,
                BaseRecipeFavorite.base_recipe_id == base_recipe_id,
            )
        )
        db.commit()
        return True
    recipe = db.get(BaseRecipe, base_recipe_id, with_for_update=True, populate_existing=True)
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
