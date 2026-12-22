"""Read the current HomeMade administration statistics."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, true
from sqlalchemy.orm import Session

from admin_accounts import require_admin
from database.db import get_db
from database.models import BaseRecipe, BaseRecipeFavorite, GenerateHistory, RecipeReport, User


router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_admin)])


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    total_accounts = select(func.count(User.id)).scalar_subquery()
    saved_ai_recipes = select(func.count(GenerateHistory.id)).where(
        GenerateHistory.source == "generated"
    ).scalar_subquery()
    open_recipe_reports = select(func.count(RecipeReport.id)).where(
        RecipeReport.status.in_(("received", "reviewing"))
    ).scalar_subquery()
    totals = select(
        total_accounts.label("total_accounts"),
        saved_ai_recipes.label("saved_ai_recipes"),
        open_recipe_reports.label("open_recipe_reports"),
    ).subquery()

    favorite_count = func.count(BaseRecipeFavorite.id).label("favorite_count")
    popular_menus = (
        select(BaseRecipe.id, BaseRecipe.name, favorite_count)
        .join(BaseRecipeFavorite, BaseRecipeFavorite.base_recipe_id == BaseRecipe.id)
        .where(BaseRecipe.status == "published")
        .group_by(BaseRecipe.id, BaseRecipe.name)
        .order_by(favorite_count.desc(), BaseRecipe.id)
        .limit(5)
        .subquery()
    )

    # Keep all four metrics in one read, including when there are no ranked menus.
    rows = db.execute(
        select(totals, popular_menus)
        .select_from(totals.outerjoin(popular_menus, true()))
        .order_by(popular_menus.c.favorite_count.desc(), popular_menus.c.id)
    ).mappings().all()
    totals_row = rows[0]
    return {
        "status": "success",
        "data": {
            "total_accounts": totals_row["total_accounts"],
            "saved_ai_recipes": totals_row["saved_ai_recipes"],
            "open_recipe_reports": totals_row["open_recipe_reports"],
            "popular_base_menus": [
                {"id": row["id"], "name": row["name"], "favorite_count": row["favorite_count"]}
                for row in rows if row["id"] is not None
            ],
        },
    }
