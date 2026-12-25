# backend/nutrition/calculator.py
"""Generated recipes retain usable estimates with uncertainty reasons.
The base-seed numeric helper raises for unresolved or invalid inputs;
neither an exact alias nor a hardcoded zero certifies grounding."""
from dataclasses import dataclass, field
from typing import Literal, TypedDict

from barcode_nutrition import product_contribution
from manual_nutrition import manual_label_contribution
from nutrition.curated_aliases import ZERO_NUTRITION_CONSTANTS
from nutrition.evidence import qualify_match
from nutrition.lookup import MacroValues, NutritionMatch, match_ingredient, match_ingredient_id
from nutrition.parser import parse_ingredient_string
from nutrition.text import normalize_alias
from nutrition.units import is_nonnegative_finite, resolve_grams_detailed, resolve_product_quantity

_MACRO_KEYS = ("calories", "protein_g", "carbs_g", "fat_g")


class TargetNutrient(TypedDict):
    actual: float | None
    source: Literal["reference", "ai_estimate"] | None
    missing_ingredients: list[str]


@dataclass
class NutritionResult:
    nutrition: dict
    partially_estimated: bool
    partially_estimated_reasons: list[str]
    ingredient_evidence: list[dict] = field(default_factory=list)
    protein_status: Literal["calculated", "estimated", "insufficient_data"] = "insufficient_data"
    target_nutrients: dict[str, TargetNutrient] = field(default_factory=dict)


@dataclass(frozen=True)
class FridgeNutritionContext:
    barcode: dict | None = None
    fallback: str | None = None
    manual_label: dict | None = None
    item_name: str | None = None
    catalog_name: str | None = None
    nutrition_id: int | None = None
    source_mode: Literal["catalog", "manual"] | None = None


def _has_deep_fry(instructions: list[str]) -> bool:
    for line in instructions:
        if "ทอด" in line.replace("ผัดทอด", "").replace("ผัด", ""):
            return True
    return False


def _accumulate_macros(totals: dict, macros: MacroValues, factor: float) -> None:
    for key in _MACRO_KEYS:
        value = getattr(macros, key)
        if is_nonnegative_finite(value):
            contribution = value * factor
            total = (totals[key] or 0.0) + contribution
            if not is_nonnegative_finite(contribution) or not is_nonnegative_finite(total):
                raise ValueError(f"nutrition arithmetic overflow: {key}")
            totals[key] = total


def _add_contribution(totals: dict, macros: MacroValues, quantity_g: float) -> None:
    _accumulate_macros(totals, macros, quantity_g / 100.0)


def _missing_macro_keys(macros: MacroValues) -> list[str]:
    return [key for key in _MACRO_KEYS if not is_nonnegative_finite(getattr(macros, key))]


def _check_servings(servings) -> None:
    if not is_nonnegative_finite(servings) or servings == 0:
        raise ValueError("servings must be a positive finite number")


def _per_serving_values(totals: dict, servings) -> dict:
    values = {key: total / servings if total is not None else None for key, total in totals.items()}
    if any(value is not None and not is_nonnegative_finite(value) for value in values.values()):
        raise ValueError("per-serving nutrition arithmetic overflow")
    return values


def _per_serving_nutrition(values: dict) -> dict:
    return {"basis": "per_serving", **{key: round(value, 1) if value is not None else None
                                        for key, value in values.items()}}


def _zero_nutrition_constant(name: str) -> MacroValues | None:
    return ZERO_NUTRITION_CONSTANTS.get(normalize_alias(name))


def compute_recipe_nutrition(db, adjusted_ingredients, instructions, servings, llm_estimator,
                             *, fridge_context=None, target_keys=()) -> NutritionResult:
    _check_servings(servings)
    target_keys = tuple(target_keys)
    explicit_source = any(context.source_mode for context in (fridge_context or {}).values())
    tracked_keys = _MACRO_KEYS if explicit_source else target_keys
    totals = dict.fromkeys(_MACRO_KEYS, None if fridge_context is not None else 0.0)
    reasons: list[str] = []
    pending_llm_estimate: list[tuple[float, dict, dict, list[str] | None]] = []
    ingredient_evidence: list[dict] = []
    target_sources: list[dict] = []
    protein_contributors = 0
    protein_estimated = False

    if not adjusted_ingredients:
        reasons.append("no ingredient evidence: empty ingredient list")
    for raw in adjusted_ingredients:
        selected = (fridge_context or {}).get(raw)
        item = parse_ingredient_string(raw, catalog_name=selected.catalog_name if selected else None)
        trace = {"ingredient": item.name, "raw": raw, "source": "unresolved", "status": "incomplete"}
        ingredient_evidence.append(trace)
        sources = dict.fromkeys(tracked_keys)
        target_sources.append(sources)
        manual_failure = None
        mode = selected.source_mode if selected else None
        if mode:
            trace["selected_source"] = mode
        if selected and selected.manual_label is not None and mode != "catalog":
            label, manual_failure = manual_label_contribution(selected.manual_label, item.quantity, item.unit)
            if label:
                _accumulate_macros(totals, MacroValues(**label["contribution"]), 1)
                trace.update(label, product_name=selected.item_name, status="calculated", reason="manual_label_unverified")
                reasons.append(f"manual_label_unverified: {item.name}")
                protein_contributors += 1
                protein_estimated = True
                sources.update(dict.fromkeys(tracked_keys, "reference"))
                continue
            trace["manual_label_reason"] = manual_failure
        if mode == "manual":
            trace["reason"] = manual_failure or "selected_manual_unavailable"
            reasons.append(f"{trace['reason']}: {item.name}")
            continue

        binding = selected.barcode if selected and not mode else None
        fallback = selected.fallback if selected and not mode else None
        if binding:
            trace.update(barcode=binding["barcode"], product_name=binding["product_name"])
            if fallback is None:
                label, fallback = product_contribution(binding, item.quantity, item.unit)
                if label:
                    _accumulate_macros(totals, MacroValues(**label["contribution"]), 1)
                    trace.update(label, status="calculated")
                    protein_contributors += 1
                    sources.update(dict.fromkeys(tracked_keys, "reference"))
                    continue
        fallback = fallback or manual_failure
        if fallback:
            trace["reason"] = fallback
            reasons.append(f"{fallback}: {item.name}")

        reference_id = selected.nutrition_id if selected else None
        if mode == "catalog" and reference_id is None:
            trace["reason"] = "selected_catalog_unavailable"
            reasons.append(f"selected_catalog_unavailable: {item.name}")
            continue
        constant = _zero_nutrition_constant(item.name) if reference_id is None else None
        if constant is not None:
            protein_contributors += 1
            protein_estimated = True
            trace.update(source="hardcoded_zero", status="estimated")
            trace.setdefault("reason", "constant_unverified")
            reasons.append(f"hardcoded zero composition; identity/source unverified: {item.name}")
            resolution = resolve_grams_detailed(item.quantity, item.unit, None)
            if resolution.grams is None:
                trace.update(status="incomplete")
                if not fallback:
                    trace["reason"] = "quantity_unresolved"
                reasons.append(f"quantity not determined: {item.raw}")
            elif resolution.source_backed is not True:
                reasons.append(f"gram conversion {resolution.method}; source unverified or estimated: {item.name}")
            if resolution.grams is not None:
                trace.update(converted_quantity={"amount": resolution.grams, "unit": "g"}, method=resolution.method)
                sources.update(dict.fromkeys(tracked_keys, "reference"))
            continue

        if item.parse_status == "unparsed":
            trace.setdefault("reason", "quantity_unresolved")
            reasons.append(f"quantity not determined: {item.raw}")
            continue

        match = (match_ingredient_id(db, reference_id) if reference_id is not None
                 else match_ingredient(db, item.name))
        qualification = qualify_match(item.name, match) if match else None
        if match and match.unit_basis == "100ml":
            # A volume reference needs volume. Never apply a gram estimate to mL.
            volume = resolve_product_quantity(item.quantity, item.unit)
            amount = volume[0] if volume and volume[1] == "ml" else None
            unit, method, source_backed = "ml", "volume", True
            if reference_id is None and volume and volume[1] == "g":
                # Preserve the evidence reason for a known mass with a name-matched volume basis.
                trace.setdefault("reason", "unsupported_nutrition_basis")
        else:
            resolution = resolve_grams_detailed(
                item.quantity, item.unit, match.portion_grams if match else None,
                verified_portion_grams=qualification.verified_portion_grams if qualification else None)
            amount, unit, method = resolution.grams, "g", resolution.method
            source_backed = resolution.source_backed
        if amount is not None and source_backed is not True:
            trace.setdefault("reason", "quantity_conversion_unverified")
            reasons.append(f"gram conversion {method}; source unverified or estimated: {item.name}")

        if match is not None and amount is not None:
            row_is_verified = qualification.identity_verified and qualification.macros_verified
            if not row_is_verified:
                reasons.append(f"DB identity/composition source unverified: {item.name}")
            # Portion uncertainty is reported for the selected conversion, not unused units.
            reasons.extend(f"{reason}: {item.name}" for reason in qualification.reasons
                           if not reason.startswith("nutrition evidence portion"))
            derivation = match.derivation if isinstance(match.derivation, dict) else {}
            generic_potato = (match.source == "INMU" and match.source_ref == "B11"
                              and normalize_alias(item.name) in {"มันฝรั่ง", "potato", "potatoes"})
            if generic_potato:
                reasons.append(f"assumed raw weight for potato: {item.name}")
            if "proxy" in derivation:
                reasons.append(f"proxy composition ({derivation['proxy']}): {item.name}")
            for key in ("energy_kcal", "carbs_g"):
                if key in derivation:
                    reasons.append(f"project-filled {key} ({derivation[key]}): {item.name}")
            if match.unit_basis != "100" + unit:
                trace.update(source=match.source, source_ref=match.source_ref)
                trace.setdefault("reason", "unsupported_nutrition_basis")
                reasons.append(f"unsupported macro basis {match.unit_basis!r}; contribution skipped: {item.name}")
                if target_keys and not mode:
                    trace.update(converted_quantity={"amount": amount, "unit": unit}, method=method)
                    pending_llm_estimate.append((amount, trace, sources, list(_MACRO_KEYS)))
                continue
            _accumulate_macros(totals, match.macros, amount / 100)
            missing = _missing_macro_keys(match.macros)
            sources.update(dict.fromkeys((key for key in tracked_keys if key not in missing), "reference"))
            if "protein_g" not in missing:
                protein_contributors += 1
                protein_estimated |= (
                    not row_is_verified or source_backed is not True or bool(fallback)
                    or generic_potato or "proxy" in derivation
                )
            status = "estimated"
            if missing:
                status = "incomplete"
            elif row_is_verified and source_backed is True and not fallback and not generic_potato:
                status = "calculated"
            trace.update(
                source=match.source, source_ref=match.source_ref, basis={"quantity": 100, "unit": unit},
                converted_quantity={"amount": amount, "unit": unit}, method=method,
                status=status,
            )
            if missing:
                trace.setdefault("reason", "macro_incomplete")
                reasons.append(f"missing or invalid {', '.join(missing)} in DB row {match.source_ref}: {item.name}")
                if not mode and unit == "g" and any(key in missing for key in target_keys):
                    pending_llm_estimate.append((amount, trace, sources, missing))
            elif generic_potato:
                trace.setdefault("reason", "assumed_raw_potato_weight")
            elif "proxy" in derivation:
                trace.setdefault("reason", "proxy_composition")
            elif any(key in derivation for key in ("energy_kcal", "carbs_g")):
                trace.setdefault("reason", "derived_macros")
            elif not row_is_verified:
                trace.setdefault("reason", "source_unverified")
            continue
        if match is None and mode:
            trace["reason"] = "selected_catalog_unavailable"
            reasons.append(f"selected_catalog_unavailable: {item.name}")
            continue
        if match is None and amount is not None:
            trace.update(converted_quantity={"amount": amount, "unit": unit}, method=method)
            pending_llm_estimate.append((amount, trace, sources, None))
            continue
        if match is not None:
            trace.update(source=match.source, source_ref=match.source_ref)
        trace.setdefault("reason", "quantity_unresolved")
        reasons.append(f"quantity or ingredient not resolved: {item.raw}")

    if pending_llm_estimate:
        names = [trace["ingredient"] for _, trace, _, _ in pending_llm_estimate]
        estimates = iter(llm_estimator.estimate(names))
        for quantity_g, trace, sources, reference_missing in pending_llm_estimate:
            name = trace["ingredient"]
            macros = next(estimates, MacroValues(None, None, None, None))
            if target_keys:
                eligible = _MACRO_KEYS if reference_missing is None else [key for key in target_keys if key in reference_missing]
                usable = {}
                for key in eligible:
                    value = getattr(macros, key)
                    if is_nonnegative_finite(value):
                        combined = (totals[key] or 0.0) + value * (quantity_g / 100.0)
                        if is_nonnegative_finite(combined / servings):
                            usable[key] = value
                macros = MacroValues(**(dict.fromkeys(_MACRO_KEYS) | usable))
            _add_contribution(totals, macros, quantity_g)
            missing = _missing_macro_keys(macros)
            sources.update(dict.fromkeys((key for key in tracked_keys if key not in missing), "ai_estimate"))
            if "protein_g" not in missing:
                protein_contributors += 1
                protein_estimated = True
            if len(missing) == len(_MACRO_KEYS):
                # No key / API error / malformed reply: nothing was actually
                # estimated, so don't word it as if an estimate happened.
                trace.setdefault("reason", "composition_unavailable")
                reasons.append(f"could not estimate composition (no usable LLM result): {name}")
            else:
                if reference_missing is None:
                    trace.update(source="llm_estimate", basis={"quantity": 100, "unit": "g"},
                                 status="incomplete" if missing else "estimated")
                    trace.setdefault("reason", "macro_incomplete" if missing else "composition_estimated")
                else:
                    trace["ai_estimated_nutrients"] = [key for key in reference_missing if key not in missing]
                    trace["status"] = "incomplete" if any(key in missing for key in reference_missing) else "estimated"
                reasons.append(f"LLM_ESTIMATE composition: {name}")

    if _has_deep_fry(instructions):
        reasons.append("deep-fry (ทอด): oil absorption not modeled, fat/kcal may be overcounted")

    per_serving = _per_serving_values(totals, servings)
    if explicit_source:
        per_serving = {key: (value or 0.0) if all(sources[key] for sources in target_sources) else None
                       for key, value in per_serving.items()}
    nutrition = _per_serving_nutrition(per_serving)
    target_nutrients: dict[str, TargetNutrient] = {}
    for key in target_keys:
        sources_for_key = [sources[key] for sources in target_sources]
        complete = bool(sources_for_key) and all(sources_for_key)
        missing_names = list(dict.fromkeys(trace["ingredient"] for trace, source in zip(ingredient_evidence, sources_for_key)
                                           if source is None and trace["ingredient"]))
        source = None
        if complete:
            source = "ai_estimate" if "ai_estimate" in sources_for_key else "reference"
        target_nutrients[key] = {
            # Measured zero constants can leave the legacy fridge subtotal unset.
            "actual": (per_serving[key] or 0.0) if complete else None,
            "source": source,
            "missing_ingredients": missing_names,
        }
    protein_status = "insufficient_data"
    if ingredient_evidence and protein_contributors == len(ingredient_evidence):
        # Some fridge-only zero contributors leave the legacy subtotal unset.
        if nutrition["protein_g"] is not None:
            protein_status = "estimated" if protein_estimated else "calculated"
    return NutritionResult(
        nutrition=nutrition,
        partially_estimated=len(reasons) > 0,
        partially_estimated_reasons=reasons,
        ingredient_evidence=ingredient_evidence,
        protein_status=protein_status,
        target_nutrients=target_nutrients,
    )


def compute_quantities_nutrition(db, quantities: list[dict], servings: int) -> NutritionResult:
    _check_servings(servings)
    if not isinstance(quantities, list) or not quantities:
        raise ValueError("explicit ingredient quantities are required")
    totals = {key: 0.0 for key in _MACRO_KEYS}
    unmatched: list[str] = []
    incomplete: list[str] = []
    reasons: list[str] = []

    for entry in quantities:
        if not isinstance(entry, dict) or not isinstance(entry.get("name"), str) or not entry["name"].strip():
            raise ValueError("ingredient name is required")
        if "quantity_g" not in entry:
            raise ValueError("explicit gram quantity is required")
        name, quantity_g = entry["name"], entry["quantity_g"]
        if not is_nonnegative_finite(quantity_g):
            raise ValueError(f"invalid gram quantity: {name}")
        constant = _zero_nutrition_constant(name)
        if constant is not None:
            _add_contribution(totals, constant, quantity_g)
            reasons.append("constant_unverified")
            continue

        match = match_ingredient(db, name)
        if match is None:
            unmatched.append(name)
            continue
        if match.unit_basis != "100g":
            incomplete.append(f"{name} (unsupported macro basis {match.unit_basis!r})")
            continue
        missing = _missing_macro_keys(match.macros)
        if missing:
            # Same policy as an unmatched name: an incomplete DB row would
            # silently undercount the missing macro(s) as 0.
            incomplete.append(f"{name} (row {match.source_ref} missing or invalid {', '.join(missing)})")
            continue
        qualification = qualify_match(name, match)
        if not (qualification.identity_verified and qualification.macros_verified):
            reasons.append("source_unverified")
        derivation = match.derivation if isinstance(match.derivation, dict) else {}
        if "proxy" in derivation:
            reasons.append("proxy_composition")
        if "energy_kcal" in derivation or "carbs_g" in derivation:
            reasons.append("derived_macros")
        _add_contribution(totals, match.macros, quantity_g)

    if unmatched or incomplete:
        raise ValueError(
            f"base-recipe ingredient(s) not found in ingredient_nutrition: {unmatched}; "
            f"matched but with incomplete/invalid macro data: {incomplete} "
            "-- add a curated alias (nutrition/data/curated_aliases.json) or a USDA search "
            "term (or point the alias at a complete row) before seeding base recipes; "
            "silently contributing 0 here would repeat the original hand-typed-nutrition problem."
        )

    return NutritionResult(
        nutrition=_per_serving_nutrition(_per_serving_values(totals, servings)),
        partially_estimated=bool(reasons),
        partially_estimated_reasons=list(dict.fromkeys(reasons)),
    )


def compute_from_quantities(db, quantities: list[dict], servings: int) -> dict:
    return compute_quantities_nutrition(db, quantities, servings).nutrition


def compute_catalog_nutrition(
    db, links, ingredients, servings, *, nutrition_by_id: dict[int, NutritionMatch] | None = None,
) -> NutritionResult:
    """Calculate the usable subtotal from catalog-backed recipe rows."""
    _check_servings(servings)
    totals = dict.fromkeys(_MACRO_KEYS)
    reasons = []
    for link in links:
        entry = ingredients.get(link.catalog_ingredient_id)
        name = entry.name if entry else link.original_name
        if link.amount is None:
            reason = "quantity_to_taste" if link.note else "quantity_unresolved"
            reasons.append(f"{reason}: {name}")
            continue
        if entry is None:
            match = match_ingredient(db, name)
        elif entry.nutrition_id is None:
            match = None
        elif nutrition_by_id is not None:
            match = nutrition_by_id.get(entry.nutrition_id)
        else:
            match = match_ingredient_id(db, entry.nutrition_id)
        if match is None:
            reasons.append(f"composition_unavailable: {name}")
            continue
        qualification = qualify_match(name, match)
        quantity = resolve_product_quantity(link.amount, link.unit)
        if match.unit_basis == "100ml":
            amount = quantity[0] if quantity and quantity[1] == "ml" else None
        elif match.unit_basis == "100g":
            if quantity and quantity[1] == "g":
                amount = quantity[0]
            else:
                resolution = resolve_grams_detailed(link.amount, link.unit, match.portion_grams,
                                                    verified_portion_grams=qualification.verified_portion_grams)
                amount = resolution.grams
                if amount is not None and not resolution.source_backed:
                    reasons.append(f"portion_unverified: {name}")
        else:
            amount = None
        if amount is None:
            reasons.append(f"quantity_unresolved: {name}")
            continue
        missing = _missing_macro_keys(match.macros)
        if missing:
            reasons.append(f"macro_incomplete: {name}")
        if not (qualification.identity_verified and qualification.macros_verified):
            reasons.append("source_unverified")
        derivation = match.derivation if isinstance(match.derivation, dict) else {}
        if "proxy" in derivation:
            reasons.append("proxy_composition")
        if "energy_kcal" in derivation or "carbs_g" in derivation:
            reasons.append("derived_macros")
        _accumulate_macros(totals, match.macros, amount / 100)
    return NutritionResult(_per_serving_nutrition(_per_serving_values(totals, servings)),
                           bool(reasons), list(dict.fromkeys(reasons)))
