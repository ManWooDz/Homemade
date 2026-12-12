"""Audit the pinned PyThaiNLP v1.0 workbook and optionally create Admin drafts."""

import argparse
from collections import Counter
from dataclasses import dataclass, replace
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from catalog_repository import catalog_key


SOURCE_URL = "https://huggingface.co/datasets/pythainlp/thai_food_v1.0/blob/1787e78/README.md"
SOURCE_SHA256 = "fff266f569688f741677eaeb7548566ec53f7f78911b47bc25e7b5423da5f40b"
KEY_PREFIX = "pythainlp-thai-food-v1:"
REFERENCE_MATERIAL = {"ลอยน้ำดอกไม้สด", "เครื่องปรุงต่าง", "การเทียบสำรับเป็นชุด"}
ORIGINAL_POSTS = {"เกี๊ยวกุ้ง", "ผัดกะเพรา"}
INGREDIENT_HEADINGS = {"น้ำพริกเครื่องปรุง", "น้ำจิ้ม", "เครื่องแต่งหน้า", "เนื้อแกง"}
METHOD_HEADINGS = {"ทำไส้", "การปรุง", "การจัดลงลังถึงนึ่ง", "วิธจัด"}
SECTION = re.compile(r"^#{2,}[ \t]+([^\n]+)$", re.MULTILINE)


@dataclass(frozen=True)
class SourceRow:
    number: int
    name: str
    status: str
    issues: tuple[str, ...] = ()
    ingredients: tuple[str, ...] = ()
    instructions: tuple[str, ...] = ()

    @property
    def seed_key(self):
        return f"{KEY_PREFIX}{self.number}"

    @property
    def source_ref(self):
        return f"PyThaiNLP Thai Food Recipe v1.0, แถว {self.number} ({self.name}) · {SOURCE_URL}"


def read_workbook(path):
    import pandas as pd

    workbook = pd.read_excel(path)
    if not {"name", "text"}.issubset(workbook.columns):
        raise ValueError("The workbook must contain the original name and text columns")
    rows = list(workbook[["name", "text"]].itertuples(index=False, name=None))
    fingerprint = sha256(json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if len(rows) != 159 or fingerprint.hexdigest() != SOURCE_SHA256:
        raise ValueError("Workbook rows differ from the reviewed PyThaiNLP v1.0 snapshot")
    return rows


def read_recipe_sections(text):
    sections = SECTION.split(text.replace("\r\n", "\n"))
    ingredients, instructions, issues = [], [], []
    has_method = False
    for heading, body in zip(sections[1::2], sections[2::2]):
        heading = heading.strip()
        lines = [line.strip() for line in body.splitlines() if line.strip()]
        if not lines:
            continue
        if heading.startswith(("เครื่องปรุง", "เครื่องน้ำ")) or heading in INGREDIENT_HEADINGS:
            for line in lines:
                item = line.removeprefix("- ")
                ingredients.append(item if heading == "เครื่องปรุง" else f"{heading} — {item}")
        elif heading.startswith("วิธี") or heading in METHOD_HEADINGS or heading == "หมายเหตุ":
            has_method |= heading != "หมายเหตุ"
            instructions.extend(([heading] if heading != "วิธีทำ" else []) + lines)
        else:
            issues.append(f"unrecognized_heading: {heading}")

    if not ingredients:
        issues.append("missing_ingredient_section")
    if not has_method:
        issues.append("missing_method_section")
    if (len(ingredients) > 150 or len(instructions) > 150
            or any(len(line) > 2000 or "\0" in line for line in ingredients + instructions)):
        issues.append("draft_field_limit")
    return tuple(ingredients), tuple(instructions), tuple(issues)


def review_rows(values):
    title_counts = Counter(catalog_key(name) for name, _ in values)
    reviewed = []
    for number, (name, description) in enumerate(values, 1):
        row = SourceRow(number, name.strip(), "draft_candidate")
        if row.name in REFERENCE_MATERIAL:
            row = replace(row, status="reference_material", issues=("preparation_or_serving_reference",))
        elif row.name in ORIGINAL_POSTS:
            issues = ("verify_original_post_for_publication",)
            if row.name == "ผัดกะเพรา":
                issues += ("compare_with_existing_stir_fried_basil",)
            row = replace(row, status="review_original_source", issues=issues)
        else:
            ingredients, instructions, issues = read_recipe_sections(description)
            if title_counts[catalog_key(row.name)] > 1:
                row = replace(row, status="review_same_title", issues=("compare_same_title_source_rows", *issues))
            elif issues:
                row = replace(row, status="review_recipe_text", issues=issues)
            else:
                row = replace(row, issues=("verify_servings_and_ingredient_quantities",))
            row = replace(row, ingredients=ingredients, instructions=instructions)
        reviewed.append(row)
    return reviewed


def apply_drafts(db, reviewed):
    from sqlalchemy import select

    from admin_catalog import IMPORTED_INGREDIENT_NOTE_PREFIX, MenuDraftData
    from database.models import BaseRecipe, BaseRecipeDraft

    existing = db.execute(select(BaseRecipe.id, BaseRecipe.name, BaseRecipe.seed_key).order_by(BaseRecipe.id)).all()
    if not existing:
        raise ValueError("Initialize the base-menu catalog before importing drafts")
    imported = {key: identity for identity, _, key in existing if key and key.startswith(KEY_PREFIX)}
    by_title = {catalog_key(name): identity for identity, name, _ in reversed(existing)}
    results = []
    for row in reviewed:
        identity = imported.get(row.seed_key)
        if identity is not None:
            status = "already_imported"
        elif row.status != "draft_candidate":
            status = row.status
        elif (identity := by_title.get(catalog_key(row.name))) is not None:
            status = "name_conflict"
        else:
            data = MenuDraftData(
                name=row.name, source_ref=row.source_ref, instructions=list(row.instructions),
                ingredients=[{"note": IMPORTED_INGREDIENT_NOTE_PREFIX + item} for item in row.ingredients],
            )
            recipe = BaseRecipe(name=data.name, seed_key=row.seed_key, status="draft", revision=0)
            db.add(recipe)
            db.flush()
            identity = recipe.id
            db.add(BaseRecipeDraft(base_recipe_id=identity, data=data.model_dump(), version=1, base_revision=0))
            imported[row.seed_key] = identity
            by_title[catalog_key(row.name)] = identity
            status = "created"
        results.append({"number": row.number, "status": status, "recipe_id": identity})
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path, help="Original or parsed workbook with the reviewed name/text columns")
    parser.add_argument("--report", type=Path, help="Write the preview to a new UTF-8 JSON file")
    parser.add_argument("--apply", action="store_true", help="Create drafts in the configured DATABASE_URL")
    args = parser.parse_args()
    try:
        reviewed = review_rows(read_workbook(args.workbook))
        preview = {
            "source": SOURCE_URL,
            "source_sha256": SOURCE_SHA256,
            "source_rows": len(reviewed),
            "counts": Counter(row.status for row in reviewed),
            "rows": [{"number": row.number, "name": row.name, "status": row.status, "issues": row.issues,
                      "source_ref": row.source_ref, "ingredient_rows": len(row.ingredients),
                      "instruction_lines": len(row.instructions)} for row in reviewed],
        }
        rendered = json.dumps(preview, ensure_ascii=False, indent=2)
        if args.report:
            with args.report.open("x", encoding="utf-8") as output:
                output.write(rendered + "\n")
        else:
            print(rendered, flush=True)
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    if args.apply:
        from database.db import SessionLocal

        if SessionLocal is None:
            parser.exit(1, "DATABASE_URL is required for --apply\n")
        try:
            with SessionLocal() as db:
                results = apply_drafts(db, reviewed)
                db.commit()
        except ValueError as error:
            parser.exit(1, f"{error}\n")
        print(json.dumps({"counts": Counter(row["status"] for row in results), "rows": results}), file=sys.stderr)


if __name__ == "__main__":
    main()
