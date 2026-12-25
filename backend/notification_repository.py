from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from database.models import BaseRecipeFavorite, Favorite, Notification, NotificationPreference, User, UserIngredient

BANGKOK = timezone(timedelta(hours=7))
DEFAULT_NOTIFICATION_PREFERENCES = {
    "expiry_enabled": True,
    "history_saved_enabled": True,
    "favorite_added_enabled": True,
    "expiry_lead_days": 3,
}


def _iso(value):
    return value.replace(tzinfo=value.tzinfo or timezone.utc).isoformat() if value else None


def public_notification(row):
    return {"id": row.id, "kind": row.kind, "target_type": row.target_type,
            "target_id": row.target_id, "payload": row.payload,
            "created_at": _iso(row.created_at), "read_at": _iso(row.read_at)}


def _active_notifications(user_id):
    # Older favorite notices may never have been withdrawn when removed.
    base_saved = select(BaseRecipeFavorite.id).where(
        BaseRecipeFavorite.user_id == user_id, BaseRecipeFavorite.base_recipe_id == Notification.target_id).exists()
    history_saved = select(Favorite.id).where(
        Favorite.user_id == user_id, Favorite.generate_history_id == Notification.target_id).exists()
    return (Notification.user_id == user_id, Notification.withdrawn_at.is_(None),
            (Notification.kind != "recipe_favorite_added")
            | ((Notification.target_type == "base_recipe") & base_saved)
            | ((Notification.target_type == "history") & history_saved))


def unread_count(db, user_id):
    return db.scalar(select(func.count()).select_from(Notification).where(
        *_active_notifications(user_id), Notification.read_at.is_(None)))


def list_notifications(db, user_id, *, state="unread", limit=20, before_id=None):
    stmt = select(Notification).where(*_active_notifications(user_id))
    stmt = stmt.where(Notification.read_at.is_(None) if state == "unread" else Notification.read_at.is_not(None))
    if before_id is not None:
        stmt = stmt.where(Notification.id < before_id)
    rows = db.scalars(stmt.order_by(Notification.id.desc()).limit(limit + 1)).all()
    return {"items": [public_notification(row) for row in rows[:limit]],
            "unread_count": unread_count(db, user_id),
            "next_before_id": rows[limit - 1].id if len(rows) > limit else None}


def mark_read(db, user_id, notification_id):
    row = db.scalar(select(Notification).where(Notification.id == notification_id, *_active_notifications(user_id)))
    if row is None:
        return None
    db.execute(update(Notification).where(Notification.id == row.id, Notification.read_at.is_(None))
               .values(read_at=datetime.now(timezone.utc)))
    db.commit()
    db.refresh(row)
    return public_notification(row)


def mark_all_read(db, user_id):
    db.execute(update(Notification).where(*_active_notifications(user_id), Notification.read_at.is_(None))
        .values(read_at=datetime.now(timezone.utc)))
    db.commit()
    return {"unread_count": unread_count(db, user_id)}


def lock_notification_owner(db, user_id):
    # Serialize expiry reconciliation with fridge edits and preference saves for the same account.
    db.scalar(select(User.id).where(User.id == user_id).with_for_update())


def _notification_insert(db, model):
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        return pg_insert(model)
    if dialect == "sqlite":
        return sqlite_insert(model)
    raise RuntimeError("Unsupported notification database")


def get_notification_preferences(db, user_id):
    preferences = db.get(NotificationPreference, user_id, populate_existing=True)
    if preferences is None:
        return DEFAULT_NOTIFICATION_PREFERENCES.copy()
    return {key: getattr(preferences, key) for key in DEFAULT_NOTIFICATION_PREFERENCES}


def save_notification_preferences(db, user_id, values):
    lock_notification_owner(db, user_id)
    stmt = _notification_insert(db, NotificationPreference).values(user_id=user_id, **values)
    db.execute(stmt.on_conflict_do_update(index_elements=[NotificationPreference.user_id], set_=values))
    db.commit()
    return values


def withdraw_ingredient_notifications(db, user_id, ingredient_id):
    db.execute(update(Notification).where(Notification.user_id == user_id,
        Notification.target_type == "ingredient", Notification.target_id == ingredient_id,
        Notification.withdrawn_at.is_(None)).values(withdrawn_at=datetime.now(timezone.utc)))


def withdraw_favorite_notifications(db, user_id, target_type, target_id):
    db.execute(update(Notification).where(Notification.user_id == user_id,
        Notification.kind == "recipe_favorite_added", Notification.target_type == target_type,
        Notification.target_id == target_id, Notification.withdrawn_at.is_(None))
        .values(withdrawn_at=datetime.now(timezone.utc)))


def record_save_notification(db, *, user_id, kind, target_type, target_id, name):
    preferences = get_notification_preferences(db, user_id)
    if kind == "recipe_history_saved":
        if not preferences["history_saved_enabled"]:
            return None
        event_key = f"history:{target_id}"
    else:
        withdraw_favorite_notifications(db, user_id, target_type, target_id)
        if not preferences["favorite_added_enabled"]:
            return None
        event_key = f"favorite:{target_type}:{uuid4().hex}"
    row = Notification(user_id=user_id, kind=kind, event_key=event_key,
        target_type=target_type, target_id=target_id, payload={"name": name[:500]},
        created_at=datetime.now(timezone.utc))
    db.add(row)
    db.flush()
    return row


def history_save_notification(db, user_id, history_id):
    row = db.scalar(select(Notification).where(Notification.user_id == user_id,
        Notification.event_key == f"history:{history_id}"))
    return public_notification(row) if row else None


def record_report_notification(db, *, user_id, report_id, name, outcome, message, created_at):
    """Add a result notification to the transaction that closes its report."""
    db.add(Notification(
        user_id=user_id, kind="recipe_report_result", event_key=f"recipe_report:{report_id}",
        target_type="recipe_report", target_id=report_id, created_at=created_at,
        payload={"name": name, "outcome": outcome, "message": message},
    ))


def sync_expiry_notifications(db, user_id, *, now=None):
    try:
        lock_notification_owner(db, user_id)
        now = now or datetime.now(timezone.utc)
        local_now = now.astimezone(BANGKOK)
        preferences = get_notification_preferences(db, user_id)
        ingredients = db.scalars(select(UserIngredient)
            .where(UserIngredient.user_id == user_id).execution_options(populate_existing=True)).all()
        recorded_expiry = {
            source.id: (source.expiry_date.isoformat(),
                        source.expiry_time.isoformat(timespec="minutes") if source.expiry_time is not None else None)
            for source in ingredients if source.expiry_date is not None
        }
        reminders = db.scalars(select(Notification).where(Notification.user_id == user_id,
            Notification.target_type == "ingredient")).all()
        for reminder in reminders:
            reminder_expiry = (reminder.payload.get("expiry_date"), reminder.payload.get("expiry_time"))
            valid = recorded_expiry.get(reminder.target_id) == reminder_expiry
            reminder.withdrawn_at = None if valid else (reminder.withdrawn_at or now)
        db.flush()
        created_ids = []
        eligible_ingredients = ingredients if preferences["expiry_enabled"] else ()
        for ingredient in eligible_ingredients:
            if ingredient.expiry_date is None:
                continue
            days = (ingredient.expiry_date - local_now.date()).days
            if days > preferences["expiry_lead_days"]:
                continue
            if days < 0 or (days == 0 and ingredient.expiry_time is not None
                            and local_now.time() >= ingredient.expiry_time):
                stage = "passed"
            else:
                stage = "today" if days == 0 else "near"
            date_value, clock = recorded_expiry[ingredient.id]
            payload = {"name": ingredient.name[:500], "expiry_date": date_value}
            occurrence = date_value
            if clock is not None:
                payload["expiry_time"] = clock
                occurrence = f"{date_value}T{clock}"
            stmt = _notification_insert(db, Notification).values(user_id=user_id, kind=f"expiry_{stage}",
                event_key=f"expiry:{ingredient.id}:{occurrence}:{stage}",
                target_type="ingredient", target_id=ingredient.id,
                payload=payload, created_at=now)
            new_id = db.scalar(stmt.on_conflict_do_nothing(index_elements=["user_id", "event_key"]).returning(Notification.id))
            if new_id is not None:
                created_ids.append(new_id)
        db.commit()
        created = db.scalars(select(Notification).where(Notification.id.in_(created_ids)).order_by(Notification.id.desc())).all() if created_ids else []
        return {"created_items": [public_notification(row) for row in created], "unread_count": unread_count(db, user_id)}
    except Exception:
        db.rollback()
        raise
