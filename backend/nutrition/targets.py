from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from nutrition.units import is_nonnegative_finite


TargetKey = Literal["calories", "protein_g"]
_Bound = Annotated[int, Field(strict=True, ge=0, le=2**53 - 1)]
_LABEL = {"calories": "พลังงาน (kcal)", "protein_g": "โปรตีน (กรัม)"}


class NutritionBounds(BaseModel):
    model_config = ConfigDict(extra="forbid")

    min: _Bound | None = None
    max: _Bound | None = None

    @model_validator(mode="after")
    def validate_bounds(self):
        if not self.model_fields_set or any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError("Supply one or two nonnull nutrition bounds")
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("Nutrition minimum cannot exceed maximum")
        return self


def compare_targets(bounds, nutrition_result):
    nutrients = nutrition_result.target_nutrients if nutrition_result is not None else {}
    rows = {}
    for key, limits in bounds.items():
        nutrient = nutrients.get(key, {})
        actual = nutrient.get("actual")
        row = limits.model_dump(exclude_none=True)
        source = nutrient.get("source")
        if (not is_nonnegative_finite(actual) or source not in {"reference", "ai_estimate"}
                or (key == "calories" and actual > 3000)):
            row.update(status="insufficient_data", actual=None, distance=None, source=None)
            if missing := nutrient.get("missing_ingredients"):
                row["missing_ingredients"] = missing
        else:
            distance = 0
            if limits.min is not None and actual < limits.min:
                distance = limits.min - actual
            elif limits.max is not None and actual > limits.max:
                distance = actual - limits.max
            row.update(status="outside" if distance else "met", actual=actual, distance=distance, source=source)
        rows[key] = row
    statuses = {row["status"] for row in rows.values()}
    overall = "outside" if "outside" in statuses else "insufficient_data" if "insufficient_data" in statuses else "met"
    return {"status": overall, "targets": rows}


def target_instructions(bounds):
    return "; ".join(
        f"{_LABEL[key]} " + " และ ".join(
            f"{word} {value}" for word, value in (("อย่างน้อย", row.min), ("ไม่เกิน", row.max)) if value is not None
        ) + " ต่อ 1 เสิร์ฟ" for key, row in bounds.items()
    )


def nutrition_retry_feedback(comparison, ingredients):
    misses = []
    for key, row in comparison["targets"].items():
        if row["status"] != "outside":
            continue
        actual = row["actual"]
        if "min" in row and actual < row["min"]:
            correction = f"เพิ่มให้ถึงอย่างน้อย {row['min']}"
        else:
            correction = f"ลดให้ไม่เกิน {row['max']}"
        misses.append(f"{_LABEL[key]} คำนวณได้ {actual} ต่อเสิร์ฟ ต้อง{correction}")
    return (f"ปรับปริมาณวัตถุดิบเพื่อให้เข้าเป้าโภชนาการ: {'; '.join(misses)}. "
            f"ปริมาณสูตรก่อนหน้า: {ingredients}. รักษาจำนวนเสิร์ฟและเงื่อนไขเดิมทั้งหมด")


def improves_targets(first, second):
    improved = False
    for key, old in first["targets"].items():
        new = second["targets"][key]
        before, after = old["distance"], new["distance"]
        if before is None:
            if new["status"] == "outside":
                return False
            continue
        if after is None or after > before:
            return False
        improved |= after < before
    return improved
