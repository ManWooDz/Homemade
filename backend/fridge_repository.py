from datetime import time
from hashlib import sha256
import json
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from catalog_repository import lock_catalog_entry, require_active_catalog_link
from database.models import UserIngredient
from image_urls import public_image_url
from notification_repository import lock_notification_owner, withdraw_ingredient_notifications

_BARCODE_BINDING_KEY = "_barcode_product"
_MANUAL_LABEL_KEY = "_manual_label"
_NUTRITION_SOURCE_KEY = "_nutrition_source"


def barcode_binding(row: UserIngredient):
    return (row.nutrition_data or {}).get(_BARCODE_BINDING_KEY)


def manual_label(row: UserIngredient):
    return (row.nutrition_data or {}).get(_MANUAL_LABEL_KEY)


def nutrition_source(row: UserIngredient):
    source = (row.nutrition_data or {}).get(_NUTRITION_SOURCE_KEY)
    return source["mode"] if source else None


def manual_nutrition_identity(row: UserIngredient):
    barcode = barcode_binding(row)
    identity = (row.name, getattr(row, "catalog_ingredient_id", None), barcode["revision"] if barcode else None)
    return sha256(json.dumps(identity, ensure_ascii=False).encode("utf-8")).hexdigest()


def _label_binding_revision(row: UserIngredient):
    barcode = barcode_binding(row)
    barcode_revision = barcode["revision"] if barcode else None
    label = manual_label(row)
    if label is not None:
        return f"{label['revision']}.{barcode_revision}" if barcode_revision else label["revision"]
    return barcode_revision


def nutrition_source_version(row: UserIngredient):
    stored = (row.nutrition_data or {}).get(_NUTRITION_SOURCE_KEY)
    identity = (manual_nutrition_identity(row), _label_binding_revision(row), stored)
    return sha256(json.dumps(identity, sort_keys=True).encode("utf-8")).hexdigest()


def nutrition_binding_revision(row: UserIngredient):
    return nutrition_source_version(row) if nutrition_source(row) else _label_binding_revision(row)


def _display_nutrition(row: UserIngredient):
    return {key: value for key, value in (row.nutrition_data or {}).items()
            if key not in (_BARCODE_BINDING_KEY, _MANUAL_LABEL_KEY, _NUTRITION_SOURCE_KEY)} or None


def _with_barcode_binding(nutrition_data, binding, *, active=True):
    return {
        **(nutrition_data or {}),
        _BARCODE_BINDING_KEY: {**binding, "active": active, "revision": uuid4().hex},
    }


def _set_manual_label(nutrition_data, label, *, active=True):
    data = dict(nutrition_data or {})
    if label is None:
        data.pop(_MANUAL_LABEL_KEY, None)
    else:
        data[_MANUAL_LABEL_KEY] = {**label, "active": active, "revision": uuid4().hex}
    return data or None


def _set_nutrition_source(row, source):
    data = dict(row.nutrition_data or {})
    if source is None:
        data.pop(_NUTRITION_SOURCE_KEY, None)
    else:
        data[_NUTRITION_SOURCE_KEY] = source
    row.nutrition_data = data or None


def _public_ingredient(row: UserIngredient):
    result = {
        "id": row.id,
        "name": row.name,
        "category": row.category,
        "image": public_image_url(row.image),
        "selected": True,
        "expiry_date": row.expiry_date.isoformat() if row.expiry_date else None,
        "expiry_time": row.expiry_time.isoformat(timespec="minutes") if row.expiry_time is not None else None,
        "nutrition_data": _display_nutrition(row),
        "quantity_amount": row.quantity_amount,
        "quantity_unit": row.quantity_unit,
        "catalog_ingredient_id": getattr(row, "catalog_ingredient_id", None),
        "manual_nutrition_identity": manual_nutrition_identity(row),
        "nutrition_source": nutrition_source(row),
        "nutrition_source_version": nutrition_source_version(row),
    }
    if binding := barcode_binding(row):
        result["barcode_product"] = {
            "barcode": binding["barcode"],
            "name": binding["product_name"],
            "revision": binding["revision"],
            "active": binding["active"],
        }
    if label := manual_label(row):
        result["manual_nutrition"] = label
    if label or result["nutrition_source"]:
        result["nutrition_binding_revision"] = nutrition_binding_revision(row)
    return result


def load_owned_fridge_items(db: Session, user_id: int, ingredient_ids):
    if not ingredient_ids:
        return {}
    rows = db.scalars(select(UserIngredient).where(
        UserIngredient.user_id == user_id, UserIngredient.id.in_(ingredient_ids)
    ))
    return {row.id: row for row in rows}


def list_user_ingredients(db: Session, user_id: int):
    rows = db.execute(
        select(UserIngredient)
        .where(UserIngredient.user_id == user_id)
        # On the same date, show timed labels in clock order, then date-only labels.
        .order_by(UserIngredient.expiry_date.asc().nulls_last(),
                  UserIngredient.expiry_time.asc().nulls_last(), UserIngredient.id.asc())
    ).scalars().all()
    return [_public_ingredient(row) for row in rows]


def insert_user_ingredient(
    db: Session,
    *,
    user_id: int,
    name,
    category,
    image,
    expiry_date=None,
    expiry_time=None,
    nutrition_data=None,
    barcode_binding=None,
    manual_nutrition=None,
    quantity_amount=None,
    quantity_unit=None,
    catalog_ingredient_id=None,
    nutrition_source_mode=None,
):
    require_active_catalog_link(catalog_ingredient_id, lock_catalog_entry(db, catalog_ingredient_id))
    if barcode_binding:
        nutrition_data = _with_barcode_binding(nutrition_data, barcode_binding)
    if manual_nutrition is not None:
        nutrition_data = _set_manual_label(nutrition_data, manual_nutrition)
    row = UserIngredient(
        user_id=user_id,
        name=name,
        category=category,
        quantity=None,
        image=image,
        expiry_date=expiry_date,
        expiry_time=time.fromisoformat(expiry_time) if expiry_time is not None else None,
        nutrition_data=nutrition_data,
        quantity_amount=quantity_amount,
        quantity_unit=quantity_unit,
        catalog_ingredient_id=catalog_ingredient_id,
    )
    if nutrition_source_mode is not None:
        _set_nutrition_source(row, {"mode": nutrition_source_mode, "revision": uuid4().hex})
    db.add(row)
    db.commit()
    db.refresh(row)
    return _public_ingredient(row)


def delete_user_ingredient(db: Session, *, user_id: int, ingredient_id: int):
    lock_notification_owner(db, user_id)
    row = db.execute(
        select(UserIngredient).where(
            UserIngredient.id == ingredient_id, UserIngredient.user_id == user_id
        )
    ).scalar_one_or_none()
    if row is None:
        return False
    withdraw_ingredient_notifications(db, user_id, ingredient_id)
    db.delete(row)
    db.commit()
    return True


def update_user_ingredient(db: Session, *, user_id: int, ingredient_id: int, values: dict | None,
                           new_binding=None, barcode_nutrition_data=None):
    # Match create and catalog publication: lock the catalog record before the account.
    catalog_id = values.get("catalog_ingredient_id") if values is not None else None
    catalog_entry = lock_catalog_entry(db, catalog_id)
    lock_notification_owner(db, user_id)
    row = load_owned_fridge_items(db, user_id, [ingredient_id]).get(ingredient_id)
    if row is None:
        return None
    catalog_changed = values is not None and "catalog_ingredient_id" in values and catalog_id != row.catalog_ingredient_id
    name_changed = values is not None and row.name != values["name"]
    label_changed = values is not None and "manual_nutrition" in values
    source_changed = values is not None and "nutrition_source" in values
    old_source = (row.nutrition_data or {}).get(_NUTRITION_SOURCE_KEY)
    old_label = manual_label(row)
    if source_changed and nutrition_source_version(row) != values["expected_nutrition_source_version"]:
        raise HTTPException(409, detail={"code": "nutrition_source_changed"})
    if label_changed:
        current_revision = old_label["revision"] if old_label else None
        if (current_revision != values["expected_manual_nutrition_revision"]
                or manual_nutrition_identity(row) != values["expected_manual_nutrition_identity"]):
            raise HTTPException(409, detail={"code": "manual_nutrition_changed"})
    if catalog_changed:
        require_active_catalog_link(catalog_id, catalog_entry)
        row.catalog_ingredient_id = catalog_id
    if source_changed and row.catalog_ingredient_id is None and values["nutrition_source"] is not None:
        raise HTTPException(422, detail={"code": "nutrition_source_requires_catalog"})
    old_binding = barcode_binding(row)
    barcode_changed = new_binding is not None and (
        old_binding is None or old_binding["barcode"] != new_binding["barcode"]
    )
    if new_binding:
        display = barcode_nutrition_data
        if display is None and old_binding and old_binding["barcode"] == new_binding["barcode"]:
            display = _display_nutrition(row)
        row.nutrition_data = _with_barcode_binding(display, new_binding)
    elif old_binding and name_changed:
        row.nutrition_data = _with_barcode_binding(_display_nutrition(row), old_binding, active=False)
    if label_changed:
        row.nutrition_data = _set_manual_label(row.nutrition_data, values["manual_nutrition"])
    elif old_label is not None:
        if name_changed or catalog_changed or barcode_changed:
            row.nutrition_data = _set_manual_label(row.nutrition_data, old_label, active=False)
        elif new_binding:
            row.nutrition_data = {**row.nutrition_data, _MANUAL_LABEL_KEY: old_label}
    if source_changed:
        mode = values["nutrition_source"]
        _set_nutrition_source(row, {"mode": mode, "revision": uuid4().hex} if mode else None)
    elif old_source:
        _set_nutrition_source(row, old_source if row.catalog_ingredient_id is not None else None)
    if values is not None:
        date_changed = row.expiry_date != values["expiry_date"]
        # Older editors omit the time. Carry it only when they keep the same date.
        if "expiry_time" in values or date_changed:
            clock = values.get("expiry_time")
            next_time = time.fromisoformat(clock) if clock is not None else None
            if date_changed or row.expiry_time != next_time:
                withdraw_ingredient_notifications(db, user_id, ingredient_id)
            row.expiry_time = next_time
        for field in ("name", "category", "expiry_date", "quantity_amount", "quantity_unit"):
            setattr(row, field, values[field])
    db.commit()
    db.refresh(row)
    return _public_ingredient(row)
