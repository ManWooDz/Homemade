"""Personal product labels transcribed by the owner of a fridge item."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from nutrition.units import is_nonnegative_finite, resolve_product_quantity

MACROS = ("calories", "protein_g", "carbs_g", "fat_g")
LabelValue = Annotated[float, Field(strict=True, ge=0, le=100_000, allow_inf_nan=False)]


class FixedBasis(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["100g", "100ml"]


class ServingBasis(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["serving"]
    quantity: Annotated[float, Field(strict=True, ge=0.001, le=100_000, allow_inf_nan=False)]
    unit: Literal["g", "ml"]


class ManualNutrition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    basis: Annotated[FixedBasis | ServingBasis, Field(discriminator="kind")]
    calories: LabelValue | None = None
    protein_g: LabelValue | None = None
    carbs_g: LabelValue | None = None
    fat_g: LabelValue | None = None

    @model_validator(mode="after")
    def require_value(self):
        if all(getattr(self, key) is None for key in MACROS):
            raise ValueError("At least one label value is required")
        return self


def manual_label_contribution(label: dict, quantity, unit):
    if not label["active"]:
        return None, "manual_label_reconfirm"
    if any(label[key] is None for key in MACROS):
        return None, "manual_label_incomplete"
    resolved = resolve_product_quantity(quantity, unit)
    if resolved is None:
        return None, "manual_label_quantity_unresolved"

    basis = label["basis"]
    kind = basis["kind"]
    basis_amount, basis_unit = (basis["quantity"], basis["unit"]) if kind == "serving" else (100, kind[3:])
    amount, resolved_unit = resolved
    if resolved_unit != basis_unit:
        return None, "manual_label_unit_mismatch"

    factor = amount / basis_amount
    values = {key: label[key] * factor for key in MACROS}
    if not all(is_nonnegative_finite(value) for value in values.values()):
        return None, "manual_label_quantity_unresolved"
    return {
        "source": "manual_product_label",
        "label_source": "manual_entry",
        "basis": {"kind": kind, "quantity": basis_amount, "unit": basis_unit},
        "converted_quantity": {"amount": amount, "unit": resolved_unit},
        "method": "direct_mass" if basis_unit == "g" else "direct_volume",
        "contribution": values,
    }, None
