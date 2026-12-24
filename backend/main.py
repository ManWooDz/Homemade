from datetime import date, datetime, timedelta, timezone
from collections import Counter
from contextlib import asynccontextmanager
from functools import partial
import logging
import math

logging.basicConfig(level=logging.INFO)

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Query, Request, Response, UploadFile, File, Form, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
import uvicorn
import json
import os
import re
import sys
import uuid
import requests
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from typing import Annotated, List, Dict, Any, Optional, Literal

from auth import (
    REFRESH_TOKEN_EXPIRE_DAYS,
    check_account_session,
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    get_current_user,
    hash_password,
    hash_token,
    is_admin_user,
    revoke_refresh_token,
    rotate_refresh_token,
    set_auth_cookies,
    verify_password,
)
from csrf import verify_same_origin
from admin_accounts import router as admin_accounts_router
from admin_catalog import router as admin_catalog_router
from admin_dashboard import router as admin_dashboard_router
from recipe_reports import router as recipe_reports_router
from food_blog import router as food_blog_router
from barcode_nutrition import BarcodeNutritionLookupError, load_barcode_binding, product_display_nutrition
from catalog_repository import (
    catalog_entries, catalog_key, catalog_payloads, load_generation_base, public_recipes, read_recipe_records,
    recipe_title_catalog_names, unique_catalog_references,
)
from database.db import get_db, SessionLocal
from database.models import BaseRecipe, BaseRecipeFavorite, BaseRecipeRevision, CatalogIngredient, RefreshToken, User, UserPreference
from nutrition.calculator import FridgeNutritionContext, compute_recipe_nutrition
from manual_nutrition import ManualNutrition
from nutrition.llm_fallback import NutritionLLMEstimator
from nutrition.targets import NutritionBounds, TargetKey, compare_targets, improves_targets, nutrition_retry_feedback, target_instructions
from email_sender import send_otp_email, validate_email_config
import otp
import registration
from fridge_repository import (
    barcode_binding, delete_user_ingredient, insert_user_ingredient, nutrition_source,
    list_user_ingredients, load_owned_fridge_items, manual_label, nutrition_binding_revision, update_user_ingredient,
)
from recipe_contracts import ingredient_names, validate_generated_recipe_shape
import custom_cooking
from image_urls import public_image_url
from user_profile import MAX_UPLOAD_BYTES, ProfileValidationError, normalize_avatar, parse_profile_age, user_payload as profile_payload, validate_display_name, validate_profile_age
from history_repository import (
    CUSTOM_COOKING_OPTION_FIELD,
    CUSTOM_COOKING_SET_FIELD,
    find_custom_cooking_history,
    get_history_embedding_snapshot,
    insert_generate_history,
    list_history,
    set_favorite,
    set_history_embedding_if_missing,
    upsert_rating,
)
from base_favorites_repository import list_base_favorite_ids, set_base_favorite
from notification_repository import (
    get_notification_preferences, history_save_notification, list_notifications, mark_all_read, mark_read,
    save_notification_preferences, sync_expiry_notifications, unread_count,
)
from embeddings import build_history_document, build_request_query, embed_history_documents, embed_request_queries
from personalization.context import PersonalizationContext, build_personalization_context
from personalization.repository import count_embedded_signals


def _harden_stdio(streams):
    # On Windows, stdout/stderr are cp874/cp1252 when piped or redirected, so any
    # print() of a character outside that codepage (KG reason arrows, emoji in
    # user prefs or LLM output) raises UnicodeEncodeError, and the endpoint's
    # outer except turns a good request into {"status":"error"}. Degrade to
    # backslash escapes once, at startup, instead of guarding every print.
    # Streams without .reconfigure (test runners swap in StringIO) are left alone.
    for stream in streams:
        try:
            stream.reconfigure(errors="backslashreplace")
        except Exception:
            pass


_harden_stdio([sys.stdout, sys.stderr])

#
#       uvicorn main:app --reload
# 

load_dotenv()
from gemini_keys import create_client
PEXELS_API_KEY = os.getenv("PEXELS_API_KEY")
# Gemini API
client = create_client()
if client is None:
    print("Warning: ไม่พบ GEMINI_API_KEY_FREE หรือ GEMINI_API_KEY ในไฟล์ .env")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    validate_email_config()
    yield


app = FastAPI(title="Homemade Recipe API", lifespan=lifespan)
app.include_router(admin_accounts_router)
app.include_router(admin_catalog_router)
app.include_router(admin_dashboard_router)
app.include_router(recipe_reports_router)
app.include_router(food_blog_router)


def user_payload(user):
    return {**profile_payload(user), "is_admin": is_admin_user(user.id)}


@app.middleware("http")
async def prevent_response_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith(("/api/admin/", "/api/food-blog/")):
        response.headers["Cache-Control"] = "no-store"
    return response

origins =[
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins, 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serves local images directory
app.mount("/images", StaticFiles(directory="images"), name="images")


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    # FastAPI's default handler for this exception echoes the rejected
    # value back in each error's "input" field, then serializes the whole
    # error list with json.dumps(..., allow_nan=False) -- if the rejected
    # value is itself NaN/Infinity (e.g. a float field with
    # allow_inf_nan=False, sent a literal NaN/Infinity JSON token), that
    # serialization step raises ValueError and the request 500s instead of
    # returning the clean 422 the validation logic already decided on.
    # Verified directly against a real server, not assumed: a raw NaN body
    # produces exactly this crash without this handler.
    #
    # Must recurse: "input" isn't always the bare rejected scalar. A
    # missing-field error's "input" is the whole parent dict, and a nested
    # model's (e.g. NutritionData) failing field carries the whole nested
    # dict — either can contain a NaN/Infinity buried inside, not just at
    # the top level. A body missing "name" alongside a NaN quantity_amount,
    # or a NutritionData.calories of NaN, both reach this path with the
    # bad float nested inside "input", not equal to it.
    def sanitize(value):
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return str(value)
        if isinstance(value, dict):
            return {k: sanitize(v) for k, v in value.items()}
        if isinstance(value, list):
            return [sanitize(v) for v in value]
        return value

    errors = []
    for error in exc.errors():
        error = dict(error)
        if "input" in error:
            error["input"] = sanitize(error["input"])
        errors.append(error)
    # jsonable_encoder for everything else, matching FastAPI's own default
    # handler exactly (dates, enums, etc.) -- only the non-finite-float
    # "input" case needed a special case above.
    return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})


from recipe_checks import (
    BASIC_INGREDIENTS, BAD_FLAVOR_PAIRS, check_ingredients, check_flavor,
    check_logic, check_nutrition, check_core, catalog_title_index, ingredient_prompt_guidance,
    _identity as ingredient_identity, _line as parse_ingredient_declaration,
)
from recipe_instructions import (
    FORMAT_ERROR, FORMAT_ERROR_DETAILS, generation_schema, instruction_prompt,
    parse_generated_recipe, public_recipe,
)

from allergen_kg.floor import ALLERGEN_LABELS, ALLERGEN_MAP, ALLERGY_TRIGGER_KEYWORDS, detect_flagged_allergens, parse_allergy_preferences
from allergen_kg.match import find_allergy_violation, format_violation_reason
from allergen_kg.resolve import allergy_blocks_ready, resolve_allergy_blocks, unavailable_blocks

# -------------------------------
# 5. Allergy Check
# -------------------------------
def _legacy_check_allergy(recipe, user_prefs):
    # Compatibility export; floor-only callers now share the production matcher.
    violation = find_allergy_violation(recipe, user_prefs, unavailable_blocks(user_prefs))
    if violation is not None:
        return False, format_violation_reason(violation)
    return True, "OK"


def check_allergy(recipe, user_prefs, resolved_blocks=None):
    # Both floor-only and KG callers use the same identity/absence policy.
    if resolved_blocks is None:
        return _legacy_check_allergy(recipe, user_prefs)
    violation = find_allergy_violation(recipe, user_prefs, resolved_blocks)
    if violation is None:
        return True, "OK"
    return False, format_violation_reason(violation)


# -------------------------------
# Main Validation Pipeline
# -------------------------------
def validate_recipe(recipe, user_ingredients, user_prefs, resolved_blocks=None, *, diagnostics=False, title_catalog=None):
    def failure(reason, stage, code, detail=None):
        result = {"status": "fail", "reason": reason}
        if diagnostics:
            detail = detail or {}
            result.update(stage=stage, reason_code=detail.get("reason_code", code))
            if detail.get("step") is not None:
                result["step"] = detail["step"]
        return result

    if isinstance(recipe, dict) and FORMAT_ERROR in recipe:
        return failure(recipe[FORMAT_ERROR], "format", "proposal_format_invalid", recipe.get(FORMAT_ERROR_DETAILS))
    valid, msg = validate_generated_recipe_shape(recipe)
    if not valid:
        return failure(msg, "format", "recipe_shape_invalid")

    # check_allergy runs right after check_ingredients, ahead of the
    # quality checks (flavor/logic/nutrition) -- this pipeline is
    # fail-fast (stops at the first failing stage), so a safety check
    # must not be ordered behind a quality check: otherwise a recipe
    # that fails an earlier quality check never has its allergy content
    # evaluated at all, silently hiding a real violation. Found via the
    # local-LLM-generator benchmark (2026-09-20), see spec.md.
    checks = [
        ("ingredients", check_ingredients),
        ("allergy", check_allergy),
        ("flavor", check_flavor),
        ("logic", check_logic),
        ("nutrition", check_nutrition),
        ("core", check_core),
    ]

    # Map each check to how it should be called
    single_arg_checks = {check_flavor, check_nutrition}

    detail = {} if diagnostics else None
    for stage, check in checks:
        if stage == "logic":
            valid, msg = check(recipe, diagnostics=detail)
        elif stage == "core":
            valid, msg = check(recipe, user_ingredients, diagnostics=detail, title_catalog=title_catalog)
        elif check in single_arg_checks:
            valid, msg = check(recipe)
        elif check == check_allergy:
            valid, msg = check(recipe, user_prefs, resolved_blocks)
        else:  # check_ingredients, check_core
            valid, msg = check(recipe, user_ingredients)

        if not valid:
            return failure(msg, stage, f"{stage}_check_failed", detail)

    return {
        "status": "pass",
        "recipe": recipe
    }

# ==========================================
# LLM Agent
# ==========================================
_PERSONALIZATION_CONTEXT_KEY = "__personalization_context"


def call_agentic_llm(ingredients, user_prefs, base_recipe, feedback=None, *, diagnostics=False):
    print("Agentic LLM (Gemini) is thinking and calculating...")

    if not client:
        return {"error": "API Key is missing. Please check your .env file."}

    try:
        personalization_block = None
        prompt_prefs = user_prefs
        if isinstance(user_prefs, dict) and _PERSONALIZATION_CONTEXT_KEY in user_prefs:
            personalization_block = user_prefs[_PERSONALIZATION_CONTEXT_KEY]
            prompt_prefs = {
                key: value
                for key, value in user_prefs.items()
                if key != _PERSONALIZATION_CONTEXT_KEY
            }

        feedback_section = ""
        if feedback:
            feedback_section = f"""
        ผลตรวจสอบจากรอบก่อนหน้า (MUST FIX): สูตรที่คุณสร้างในรอบก่อนไม่ผ่านการตรวจสอบ เนื่องจาก: "{feedback}"
        กรุณาแก้ไขปัญหานี้โดยเฉพาะในรอบนี้ โดยยังคงรักษาส่วนอื่นที่ถูกต้องไว้เหมือนเดิม
        """

        prompt_additions = feedback_section
        if personalization_block:
            prompt_additions = f"{personalization_block}\n{feedback_section}"

        prompt = f"""
        คุณคือ Executive Chef และนักโภชนาการคลินิกที่มีประสบการณ์สูง
        หน้าที่ของคุณคือการนำ "สูตรอาหารตั้งต้น" มาดัดแปลงให้เข้ากับ "วัตถุดิบที่ผู้ใช้มี" และ "เงื่อนไขโภชนาการ"
        โดยต้องคำนึงถึงความปลอดภัยทางอาหาร (Food Safety) และหลักการทำอาหารที่ถูกต้องเป็นอันดับหนึ่ง

        ข้อมูลของคุณมีดังนี้:
        1. วัตถุดิบที่ผู้ใช้มี : {ingredients}
        2. เงื่อนไขและข้อควรระวังของผู้ใช้: {prompt_prefs}
        3. สูตรอาหารตั้งต้น (อ้างอิงโภชนาการจากสูตรนี้): {base_recipe}
        {ingredient_prompt_guidance(ingredients)}
        รายการวัตถุดิบนี้บอกเฉพาะชนิดที่ผู้ใช้ระบุว่ามี ไม่ได้ระบุปริมาณคงเหลือจริง
        ห้ามสรุปว่าวัตถุดิบเพียงพอ ไม่เพียงพอ หรือต้องซื้อเพิ่มจากรายการนี้
        servings คือจำนวนที่เสิร์ฟของสูตรนี้
        ปริมาณใน adjusted_ingredients ต้องเป็นปริมาณรวมสำหรับทั้งสูตร ซึ่งครอบคลุมจำนวนที่เสิร์ฟตาม servings
        ค่า calories, protein_g, carbs_g และ fat_g ใน nutrition ต้องเป็นค่าต่อ 1 ที่เสิร์ฟ
        หากประมาณค่าโภชนาการเป็นค่ารวมทั้งสูตร ต้องหารด้วย servings ก่อนตอบ
        {prompt_additions}
        กฎเหล็กด้านความปลอดภัยและคุณภาพ (MUST FOLLOW STRICTLY):
        1. ความปลอดภัยอาหาร (Food Safety): ห้ามแนะนำให้รับประทานเนื้อสัตว์ดิบ (ยกเว้นวัตถุดิบที่ระบุว่าทานดิบได้) ต้องระบุการทำเนื้อสัตว์ ไก่ หมู หรืออาหารทะเลให้สุกอย่างชัดเจน และห้ามมีขั้นตอนที่เสี่ยงต่อการปนเปื้อนข้าม (Cross-contamination)
        2. ข้อควรระวังการแพ้ (Allergy Risks): ต้องตรวจสอบและปฏิบัติตาม {prompt_prefs} อย่างเคร่งครัด หากมีการแพ้อาหาร ห้ามใส่วัตถุดิบนั้นและวัตถุดิบแฝงเด็ดขาด
        3. ปริมาณและสัดส่วน (Logical Proportions): กำหนดปริมาณวัตถุดิบและเครื่องปรุงให้อยู่ในเกณฑ์มาตรฐานที่มนุษย์ทานได้จริง ห้ามใส่เครื่องปรุงรสจัดเกินไป (เช่น เกลือ 5 ช้อนโต๊ะ หรือน้ำมัน 1 ถ้วย)
        4. ขั้นตอนสมเหตุสมผล (Logical Workflow): ระบุวิธีและลำดับการปรุงให้ชัด การผัด/ทอดแบบใช้น้ำมันต้องประกาศน้ำมันและระบุการใช้ก่อนหรือขณะปรุง วิธีไร้น้ำมันต้องบอกวิธีให้ชัดเจน
        5. ความเข้ากันของรสชาติ (Flavor Pairing): ใช้กฎของ HomeMade ตามบริบทที่ระบุด้านล่าง ไม่ตัดสินว่าคู่ส่วนผสมผิดทุกเมนูจากชื่อที่ปรากฏร่วมกัน
        6. ห้ามมโนวัตถุดิบ (No Hallucination): ใช้วัตถุดิบเฉพาะที่มีใน {ingredients} และสามารถเสริมด้วยเครื่องปรุงพื้นฐานสามัญประจำบ้าน (เกลือ, พริกไทย, น้ำมัน, น้ำปลา, ซีอิ๊ว, น้ำตาล, น้ำเปล่า) ได้เท่านั้น ห้ามคิดค้นวัตถุดิบขึ้นมาเอง

        คำสั่ง:
        - ปรับปรุงขั้นตอนและคำนวณโภชนาการใหม่ (Calories, Protein, Carbs, Fat) ให้ใกล้เคียงความเป็นจริงที่สุด
        - ตอบกลับมาเป็นรูปแบบ JSON เท่านั้น ห้ามมีข้อความอื่นปนเด็ดขาด โดยใช้โครงสร้างดังนี้:
        
        {{
            "recipe_name": "ชื่อเมนูที่สมเหตุสมผล (MUST BE IN ENGLISH)",
            "servings": 2,
            "estimated_total_time": {{"min_minutes": 15, "max_minutes": 20}},
            "adjusted_ingredients": ["วัตถุดิบ 1 (พร้อมระบุปริมาณที่ถูกต้อง IN THAI)", "วัตถุดิบ 2 (IN THAI)"],
            "diet_tags": ["tag1 (MUST BE IN ENGLISH)", "tag2 (MUST BE IN ENGLISH)"],
            "nutrition": {{
                "basis": "per_serving",
                "calories": ตัวเลข,
                "protein_g": ตัวเลข,
                "carbs_g": ตัวเลข,
                "fat_g": ตัวเลข
            }},
            "instructions": [{{"action": "mix", "ingredients": ["i1"], "targets": [], "excluded": []}}],
            "safety_warning": "คำเตือนความปลอดภัย (IN THAI) เช่น เรื่องการแพ้อาหาร (หากไม่มีให้ใส่ข้อความว่า 'ระวังความร้อนขณะประกอบอาหาร')"
        }}
        """
        
        # API to Gemini
        prompt += instruction_prompt(ingredients)
        response = client.models.generate_content(
            # model='gemini-2.5-flash-lite',
            model='gemini-3.1-flash-lite-preview',
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_json_schema=generation_schema(ingredients),
            ),
        )
        
        return parse_generated_recipe(response.text, ingredients, diagnostics=diagnostics)
    except Exception as e:
        print(f"Gemini API Error: {type(e).__name__}")
        return {
            "error": "ไม่สามารถสร้างสูตรอาหารได้ในขณะนี้",
            "details": str(e)
        }

# ==========================================
#  API Endpoint (ช่องทางรับส่งข้อมูล)
# ==========================================

@app.get("/api/recipes")
def get_all_recipes(db: Session = Depends(get_db)):
    try:
        recipes = read_recipe_records(db, select(BaseRecipe).where(BaseRecipe.status == "published"))
        return {"status": "success", "data": public_recipes(db, recipes)}
    except Exception as e:
        return {"status": "error", "message": str(e)}


@app.get("/api/ingredient-catalog")
def get_ingredient_catalog(
    q: str = Query("", max_length=200, pattern=r"^[^\x00]*$"),
    id: int | None = Query(None, ge=1, le=2_147_483_647),
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"status": "success", "data": catalog_payloads(
        db, catalog_entries(db, q, active_only=True, ingredient_id=id), include_nutrition=True,
    )}



class NutritionData(BaseModel):
    # System boundary (client-writable via POST /api/user-ingredients), not
    # just a UI-read-only display value — reject unknown fields, coerce
    # nothing implicitly. allow_inf_nan=False (model-level, applies to every
    # float field here) closes the same NaN/Infinity boundary gap fixed on
    # quantity_amount -- a literal NaN in calories/protein_g/etc. would
    # otherwise pass field validation and only surface later as a nested
    # NaN inside a DIFFERENT error's "input" (see the global
    # RequestValidationError handler's docstring for why that matters).
    model_config = {"extra": "forbid", "allow_inf_nan": False}
    basis: Literal["per_100g_or_ml"]
    calories: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None


QuantityUnit = Literal[
    "ชิ้น", "กรัม", "กก.", "มล.", "ลิตร", "ขวด", "ถุง", "แพ็ค", "ฟอง", "หัว", "ลูก", "ห่อ",
]
BarcodeCode = Annotated[str, Field(strict=True, pattern=r"^[0-9]{8,14}$")]
NutritionSource = Literal["catalog", "manual"]
ExpiryTime = Annotated[str, Field(strict=True, min_length=5, max_length=5,
                                  pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]


class UserIngredientCreate(BaseModel):
    name: str
    category: str = "Other"
    image: str = "/images/No-image-available.png"
    expiry_date: Optional[date] = None
    expiry_time: ExpiryTime | None = None
    nutrition_data: Optional[NutritionData] = None
    manual_nutrition: ManualNutrition | None = None
    nutrition_source: NutritionSource | None = None
    barcode_code: BarcodeCode | None = None
    catalog_ingredient_id: Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)] | None = None
    # Real, user-entered quantity — distinct from the legacy `quantity`
    # string column, left untouched/unused. amount is a client-writable
    # system boundary: reject non-positive/NaN/Infinity/absurd values here,
    # not just in the frontend's number input, since a stored NaN would
    # break JSON serialization on every future GET for this user.
    quantity_amount: Optional[float] = Field(default=None, gt=0, allow_inf_nan=False, le=100000)
    quantity_unit: Optional[QuantityUnit] = None

    @model_validator(mode="after")
    def _validate_ingredient_fields(self):
        if self.expiry_time is not None and self.expiry_date is None:
            raise ValueError("expiry_time requires expiry_date")
        if self.quantity_unit is not None and self.quantity_amount is None:
            raise ValueError("quantity_unit requires quantity_amount")
        if self.nutrition_source is not None and self.catalog_ingredient_id is None:
            raise ValueError("nutrition_source requires a catalog ingredient")
        return self

class UserIngredientUpdate(BaseModel):
    model_config = {"extra": "forbid"}
    name: str = Field(min_length=1, max_length=200, strict=True)
    category: Literal["Meat & poultry", "Vegetables", "Fruits", "Other"]
    expiry_date: Optional[date]
    expiry_time: ExpiryTime | None = None
    quantity_amount: Optional[float] = Field(gt=0, le=100000, allow_inf_nan=False, strict=True)
    quantity_unit: Optional[QuantityUnit]
    barcode_code: BarcodeCode | None = None
    manual_nutrition: ManualNutrition | None = None
    expected_manual_nutrition_revision: Annotated[str, Field(strict=True, pattern=r"^[a-f0-9]{32}$")] | None = None
    expected_manual_nutrition_identity: Annotated[str, Field(strict=True, pattern=r"^[a-f0-9]{64}$")] | None = None
    nutrition_source: NutritionSource | None = None
    expected_nutrition_source_version: Annotated[str, Field(strict=True, pattern=r"^[a-f0-9]{64}$")] | None = None
    catalog_ingredient_id: Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)] | None = None

    @field_validator("name")
    @classmethod
    def _trim_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("name is required")
        return value

    @model_validator(mode="after")
    def _validate_ingredient_fields(self):
        if self.expiry_time is not None and self.expiry_date is None:
            raise ValueError("expiry_time requires expiry_date")
        if self.quantity_unit is not None and self.quantity_amount is None:
            raise ValueError("quantity_unit requires quantity_amount")
        label_fields = {"manual_nutrition", "expected_manual_nutrition_revision", "expected_manual_nutrition_identity"}
        supplied = label_fields.intersection(self.model_fields_set)
        if supplied and (supplied != label_fields or self.expected_manual_nutrition_identity is None):
            raise ValueError("manual_nutrition requires its expected revision and product identity")
        source_fields = {"nutrition_source", "expected_nutrition_source_version"}
        if self.model_fields_set & source_fields and (
            not source_fields <= self.model_fields_set or self.expected_nutrition_source_version is None
        ):
            raise ValueError("nutrition_source requires its expected version")
        return self


class UserIngredientBarcodeRelink(BaseModel):
    model_config = {"extra": "forbid"}
    barcode_code: BarcodeCode


# get ingredient images from folder images/ingredients
@app.get("/api/ingredient-images")
async def get_ingredient_images():
    images_dir = os.path.join(os.path.dirname(__file__), "images", "ingredients")
    try:
        images = []
        if os.path.exists(images_dir):
            for file in os.listdir(images_dir):
                if file.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
                    images.append(public_image_url(f"images/ingredients/{file}"))
        
        fallback = "/images/No-image-available.png"
        return {"status": "success", "data": {"images": images, "fallback": fallback}}
    except Exception as e:
        return {"status": "error", "message": str(e)}

# search online ingredient images via Pexels
@app.get("/api/ingredient-images/search")
async def search_ingredient_images(q: str):
    if not PEXELS_API_KEY:
        return {"status": "error", "message": "PEXELS_API_KEY not configured"}
    if not q.strip():
        return {"status": "success", "data": {"images": []}}
    try:
        response = requests.get(
            "https://api.pexels.com/v1/search",
            headers={"Authorization": PEXELS_API_KEY},
            params={"query": q, "per_page": 12},
            timeout=10,
        )
        response.raise_for_status()
        photos = response.json().get("photos", [])
        images = [photo["src"]["medium"] for photo in photos]
        return {"status": "success", "data": {"images": images}}
    except Exception as e:
        return {"status": "error", "message": str(e)}

# upload/capture a custom ingredient image, saved to images/ingredients
@app.post("/api/ingredient-images/upload")
async def upload_ingredient_image(file: UploadFile = File(...)):
    images_dir = os.path.join(os.path.dirname(__file__), "images", "ingredients")
    allowed_ext = {".png", ".jpg", ".jpeg", ".webp"}
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in allowed_ext:
        return {"status": "error", "message": f"Unsupported file type: {ext or 'unknown'}"}
    try:
        os.makedirs(images_dir, exist_ok=True)
        filename = f"{uuid.uuid4().hex}{ext}"
        file_path = os.path.join(images_dir, filename)
        with open(file_path, "wb") as f:
            f.write(await file.read())
        url = public_image_url(f"images/ingredients/{filename}")
        return {"status": "success", "data": {"image": url}}
    except Exception as e:
        return {"status": "error", "message": str(e)}

BARCODE_CODE_PATTERN = re.compile(r"^\d{8,14}$")

CATEGORY_KEYWORD_MAP = {
    "Meat & poultry": ["meat", "poultry", "meats", "fish", "seafood"],
    "Vegetables": ["vegetable", "vegetables"],
    "Fruits": ["fruit", "fruits"],
}

def _map_off_category(categories_tags):
    tags = " ".join(categories_tags or []).lower()
    for category, keywords in CATEGORY_KEYWORD_MAP.items():
        if any(keyword in tags for keyword in keywords):
            return category
    return "Other"


def _off_float(nutriments, key):
    value = nutriments.get(key)
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _map_off_nutrition(nutriments):
    """Raw per-100g/100ml nutrition from Open Food Facts, kept separate from
    (never fed into) the nutrition engine's own computed/estimated nutrition.
    Real OFF data is often partial — a missing individual macro stays None
    rather than dropping the whole record."""
    if not nutriments:
        return None
    calories = _off_float(nutriments, "energy-kcal_100g")
    if calories is None:
        # Some products only carry energy in kJ, not kcal directly.
        energy_kj = _off_float(nutriments, "energy-kj_100g") or _off_float(nutriments, "energy_100g")
        if energy_kj is not None:
            calories = round(energy_kj / 4.184, 1)
    if calories is None:
        return None
    return {
        "basis": "per_100g_or_ml",
        "calories": calories,
        "protein_g": _off_float(nutriments, "proteins_100g"),
        "carbs_g": _off_float(nutriments, "carbohydrates_100g"),
        "fat_g": _off_float(nutriments, "fat_100g"),
    }

# lookup ingredient info from Open Food Facts by barcode
@app.get("/api/barcode-lookup")
def barcode_lookup(code: str, current_user: User = Depends(get_current_user)):
    if not BARCODE_CODE_PATTERN.match(code):
        return {"status": "error", "message": "Invalid barcode format"}
    try:
        response = requests.get(
            f"https://world.openfoodfacts.org/api/v2/product/{code}.json",
            params={
                "fields": "product_name_th,product_name,generic_name,brands,image_front_url,categories_tags,nutriments"
            },
            headers={"User-Agent": "Homemade-Capstone/1.0 (student capstone project)"},
            timeout=10,
        )
        response.raise_for_status()
        payload = response.json()
        if payload.get("status") != 1:
            return {"status": "error", "message": "Product not found"}
        product = payload.get("product", {})
        name = (
            product.get("product_name_th")
            or product.get("product_name")
            or product.get("generic_name")
            or product.get("brands")
        )
        if not name:
            return {"status": "error", "message": "Product not found"}
        category = _map_off_category(product.get("categories_tags"))
        image = product.get("image_front_url") or ""
        nutrition_data = _map_off_nutrition(product.get("nutriments"))
        return {
            "status": "success",
            "data": {
                "name": name,
                "category": category,
                "image": image,
                "nutrition_data": nutrition_data,
            },
        }
    except requests.RequestException as e:
        return {"status": "error", "message": f"Could not reach Open Food Facts: {e}"}
    except Exception as e:
        return {"status": "error", "message": str(e)}

# get user ingredients from database (PostgreSQL: user_ingredients table)
@app.get("/api/user-ingredients")
async def get_user_ingredients(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        ingredients = list_user_ingredients(db, current_user.id)
        return {"status": "success", "data": ingredients, "supports_expiry_time": True}
    except Exception as e:
        return {"status": "error", "message": str(e)}

# add user ingredients to database (PostgreSQL: user_ingredients table)
@app.post("/api/user-ingredients", dependencies=[Depends(verify_same_origin)])
async def add_user_ingredient(
    ingredient: UserIngredientCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    binding = None
    display_nutrition = ingredient.nutrition_data.model_dump() if ingredient.nutrition_data else None
    if ingredient.barcode_code is not None:
        db.close()
        binding = await _confirm_barcode_product(ingredient.barcode_code)
        display_nutrition = product_display_nutrition(binding) or display_nutrition
    db.close()
    return await run_in_threadpool(_save_new_ingredient, db, user_id, ingredient, binding, display_nutrition)


def _save_new_ingredient(db, user_id, ingredient, binding, display_nutrition):
    try:
        created = insert_user_ingredient(
            db,
            user_id=user_id,
            name=ingredient.name,
            category=ingredient.category,
            image=ingredient.image,
            expiry_date=ingredient.expiry_date,
            expiry_time=ingredient.expiry_time,
            nutrition_data=display_nutrition,
            barcode_binding=binding,
            manual_nutrition=ingredient.manual_nutrition.model_dump() if ingredient.manual_nutrition is not None else None,
            quantity_amount=ingredient.quantity_amount,
            quantity_unit=ingredient.quantity_unit,
            catalog_ingredient_id=ingredient.catalog_ingredient_id,
            nutrition_source_mode=ingredient.nutrition_source,
        )
        return {"status": "success", "data": created}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        return {"status": "error", "message": str(e)}
    finally:
        db.close()


async def _confirm_barcode_product(code):
    try:
        return await run_in_threadpool(load_barcode_binding, code)
    except BarcodeNutritionLookupError:
        raise HTTPException(status_code=502, detail="Could not confirm barcode product") from None


@app.put("/api/user-ingredients/{ingredient_id}", dependencies=[Depends(verify_same_origin)])
async def edit_user_ingredient(
    ingredient_id: int,
    ingredient: UserIngredientUpdate | UserIngredientBarcodeRelink,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    if not 1 <= ingredient_id <= 2_147_483_647:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    binding = None
    if ingredient.barcode_code is not None:
        if not load_owned_fridge_items(db, user_id, [ingredient_id]):
            raise HTTPException(status_code=404, detail="Ingredient not found")
        db.close()
        binding = await _confirm_barcode_product(ingredient.barcode_code)
    values = None
    if isinstance(ingredient, UserIngredientUpdate):
        values = ingredient.model_dump(exclude={"barcode_code", "manual_nutrition"}, exclude_unset=True)
        if "manual_nutrition" in ingredient.model_fields_set:
            values["manual_nutrition"] = ingredient.manual_nutrition.model_dump() if ingredient.manual_nutrition else None
    db.close()
    return await run_in_threadpool(_save_ingredient_edit, db, user_id, ingredient_id, values, binding)


def _save_ingredient_edit(db, user_id, ingredient_id, values, binding):
    try:
        updated = update_user_ingredient(
            db, user_id=user_id, ingredient_id=ingredient_id, values=values,
            new_binding=binding, barcode_nutrition_data=product_display_nutrition(binding) if binding else None,
        )
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not save ingredient") from None
    finally:
        db.close()
    if updated is None:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    return {"status": "success", "data": updated}


# delete user ingredients from database (PostgreSQL: user_ingredients table)
@app.delete("/api/user-ingredients/{ingredient_id}", dependencies=[Depends(verify_same_origin)])
async def remove_user_ingredient(
    ingredient_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        deleted = delete_user_ingredient(db, user_id=current_user.id, ingredient_id=ingredient_id)
        if not deleted:
            return {"status": "error", "message": "Ingredient not found"}
        return {"status": "success"}
    except Exception as e:
        return {"status": "error", "message": str(e)}


RatingTag = Literal["Delicious", "Great", "Tasty", "Not Bad", "Meh"]


class RatingRequest(BaseModel):
    model_config = {"extra": "forbid"}
    stars: int = Field(ge=1, le=5, strict=True)
    tag: Optional[RatingTag] = None
    feedback: Optional[str] = Field(default=None, max_length=240)

    @field_validator("feedback")
    @classmethod
    def _blank_feedback_is_null(cls, value):
        if value is None or not value.strip():
            return None
        return value


@app.get("/api/history")
async def get_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"status": "success", "data": list_history(db, current_user.id)}


# Postgres binds ids as INTEGER: anything above 2**31-1 would raise DataError
# (a 500) if it reached the DB, so out-of-range ids are rejected as 422 here.
PositiveInt32Id = Annotated[int, Path(ge=1, le=2_147_483_647)]


class NotificationPreferenceUpdate(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")

    expiry_enabled: bool
    history_saved_enabled: bool
    favorite_added_enabled: bool
    expiry_lead_days: int = Field(ge=0, le=30)


def require_notification_preferences_account(
    expected_user_id: Annotated[int, Header(alias="X-Homemade-Account", ge=1, le=2_147_483_647)],
    current_user: User = Depends(get_current_user),
) -> User:
    # A stale tab can retry after its cookies have switched to a different account.
    if expected_user_id != current_user.id:
        raise HTTPException(status_code=409, detail="Notification preferences account changed")
    return current_user


@app.get("/api/notifications/preferences")
def read_notification_preferences(
    response: Response,
    current_user: User = Depends(require_notification_preferences_account),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        return {"status": "success", "data": get_notification_preferences(db, current_user.id)}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Notification preferences unavailable")


@app.put("/api/notifications/preferences", dependencies=[Depends(verify_same_origin)])
def update_notification_preferences(
    body: NotificationPreferenceUpdate,
    response: Response,
    current_user: User = Depends(require_notification_preferences_account),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        return {"status": "success", "data": save_notification_preferences(db, current_user.id, body.model_dump())}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Could not update notification preferences")


@app.get("/api/notifications")
async def get_notifications(
    state: Literal["unread", "read"] = "unread",
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    before_id: Annotated[int | None, Query(ge=1, le=2_147_483_647)] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return {"status": "success", "data": list_notifications(db, current_user.id, state=state, limit=limit, before_id=before_id)}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Notifications unavailable")


@app.post("/api/notifications/sync", dependencies=[Depends(verify_same_origin)])
async def sync_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return {"status": "success", "data": sync_expiry_notifications(db, current_user.id)}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Notifications unavailable")


@app.put("/api/notifications/read-all", dependencies=[Depends(verify_same_origin)])
async def read_all_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return {"status": "success", "data": mark_all_read(db, current_user.id)}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Could not update notifications")


@app.put("/api/notifications/{notification_id}/read", dependencies=[Depends(verify_same_origin)])
async def read_notification(notification_id: PositiveInt32Id,
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        record = mark_read(db, current_user.id, notification_id)
        count = unread_count(db, current_user.id) if record is not None else None
    except Exception:
        db.rollback()
        raise HTTPException(status_code=503, detail="Could not update notification")
    if record is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    return {"status": "success", "data": record, "unread_count": count}


async def embed_rated_history_best_effort(db, *, user_id, history_id, rating) -> None:
    """Embed a signal after its rating commits, without holding a remote-work transaction."""
    if os.getenv("PERSONALIZATION_ENABLED", "1") == "0" or rating["stars"] not in (1, 2, 4, 5):
        return

    stage = "history_snapshot"
    try:
        snapshot = get_history_embedding_snapshot(db, user_id=user_id, history_id=history_id)
        stage = "history_snapshot_close"
        db.close()
        if snapshot is None or snapshot.embedding is not None:
            return

        stage = "history_embedding"
        document = build_history_document(
            snapshot.recipe_name, snapshot.adjusted_ingredients, snapshot.diet_tags
        )
        embedding = (await run_in_threadpool(embed_history_documents, [document]))[0]
        stage = "history_embedding_update"
        # Session.close() releases the refresh/read transaction; reusing the
        # session here opens a new transaction only for the conditional update.
        set_history_embedding_if_missing(
            db, user_id=user_id, history_id=history_id, embedding=embedding
        )
    except Exception as error:
        try:
            db.rollback()
        except Exception:
            pass
        logging.getLogger("personalization").warning(
            "[personalization] stage=%s user_id=%s history_id=%s error=%s",
            stage, user_id, history_id, type(error).__name__,
        )
    finally:
        try:
            db.close()
        except Exception:
            pass


@app.put("/api/history/{history_id}/rating", dependencies=[Depends(verify_same_origin)])
async def put_history_rating(
    history_id: PositiveInt32Id,
    body: RatingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id = current_user.id
    saved = upsert_rating(
        db,
        user_id=user_id,
        history_id=history_id,
        stars=body.stars,
        tag=body.tag,
        feedback=body.feedback,
    )
    if saved is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="History not found")
    await embed_rated_history_best_effort(
        db, user_id=user_id, history_id=history_id, rating=saved
    )
    return {"status": "success", "data": saved}


def _set_history_favorite(db, user, history_id, favorite):
    notifications = []
    if not set_favorite(db, user_id=user.id, history_id=history_id, favorite=favorite, notifications=notifications):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="History not found")
    return {"status": "success", "data": {"is_favorite": favorite}, "notification": notifications[0] if notifications else None}


@app.put("/api/history/{history_id}/favorite", dependencies=[Depends(verify_same_origin)])
async def put_history_favorite(
    history_id: PositiveInt32Id,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _set_history_favorite(db, current_user, history_id, True)


@app.delete("/api/history/{history_id}/favorite", dependencies=[Depends(verify_same_origin)])
async def delete_history_favorite(
    history_id: PositiveInt32Id,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _set_history_favorite(db, current_user, history_id, False)


@app.get("/api/base-favorites")
async def get_base_favorites(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"status": "success", "data": list_base_favorite_ids(db, current_user.id)}


@app.get("/api/base-favorites/{recipe_id}/recipe")
def get_favorite_base_recipe(
    recipe_id: PositiveInt32Id, current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = read_recipe_records(db, select(BaseRecipe).join(BaseRecipeFavorite).where(
        BaseRecipe.id == recipe_id, BaseRecipeFavorite.user_id == current_user.id,
        BaseRecipe.status.in_(("published", "disabled"))
    ))
    if not records:
        raise HTTPException(404, detail="Recipe not found")
    row, _ = records[0]
    if row.status == "disabled":
        snapshot = db.get(BaseRecipeRevision, (row.id, row.revision))
        if snapshot is not None and "public_recipe" in snapshot.data:
            return {"status": "success", "data": snapshot.data["public_recipe"]}
    return {"status": "success", "data": public_recipes(db, records)[0]}


def _set_base_favorite(db, user, recipe_id, favorite):
    notifications = []
    if not set_base_favorite(db, user_id=user.id, base_recipe_id=recipe_id, favorite=favorite, notifications=notifications):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")
    return {"status": "success", "data": {"is_favorite": favorite}, "notification": notifications[0] if notifications else None}


@app.put("/api/base-favorites/{recipe_id}", dependencies=[Depends(verify_same_origin)])
def put_base_favorite(
    recipe_id: PositiveInt32Id,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _set_base_favorite(db, current_user, recipe_id, True)


@app.delete("/api/base-favorites/{recipe_id}", dependencies=[Depends(verify_same_origin)])
async def delete_base_favorite(
    recipe_id: PositiveInt32Id,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _set_base_favorite(db, current_user, recipe_id, False)


def resolve_blocks_for_request(user_prefs):
    # Resolved once per request, before the retry loop: prefs never change
    # between attempts, and no DB session is held open across LLM calls.
    if not detect_flagged_allergens(user_prefs):
        return {}
    if SessionLocal is None:
        return unavailable_blocks(user_prefs)
    try:
        db = SessionLocal()
        try:
            return resolve_allergy_blocks(db, user_prefs)
        finally:
            db.close()
    except Exception:
        logging.getLogger("allergen_kg").exception("[allergen_kg] could not open a session -- floor only")
        return unavailable_blocks(user_prefs)


def _print_safe(message):
    # Windows consoles on legacy codepages (cp874/cp1252) cannot encode the
    # KG chain arrow in violation reasons; a log line must never crash the
    # request, so degrade to backslash escapes instead of raising.
    try:
        print(message)
    except UnicodeEncodeError:
        encoding = getattr(sys.stdout, "encoding", None) or "ascii"
        print(message.encode(encoding, errors="backslashreplace").decode(encoding))


def save_generate_history(db, user, request, final_output):
    _lock_generation_account(db, user)
    return _insert_validated_history(db, user.id, request, final_output)


def _lock_generation_account(db, user):
    expected_version = user.session_version
    latest = db.get(User, user.id, with_for_update=True, populate_existing=True)
    check_account_session(db, latest, expected_version)


def _insert_validated_history(db, user_id, request, final_output):
    # A recipe that already passed validation must never be lost because the
    # history write failed — swallow, roll back, log safely, return None.
    try:
        return insert_generate_history(
            db, user_id=user_id, request_recipe=request.recipe, final_output=final_output
        )
    except Exception as e:
        try:
            db.rollback()
        except Exception:
            pass
        _print_safe(f"[History] could not save generate history: {type(e).__name__}")
        return None


def save_generation_result(db, user, request, final_output):
    """Keep the locked history transaction and notification lookup on one worker."""
    try:
        history_id = save_generate_history(db, user, request, final_output)
        notice = history_save_notification(db, user.id, history_id) if history_id is not None else None
        return history_id, notice
    finally:
        db.close()


def _custom_recipe_response(data, selection, history_id, notice=None):
    if data[CUSTOM_COOKING_OPTION_FIELD] != selection["option"]["id"]:
        return {"status": "error", "code": "menu_selection_completed"}
    public_data = {key: value for key, value in data.items()
                   if key not in (CUSTOM_COOKING_SET_FIELD, CUSTOM_COOKING_OPTION_FIELD)}
    return {"status": "success", "data": {**public_data, "history_id": history_id}, "notification": notice}


def _save_custom_recipe(db, user, request, final_output, selection):
    try:
        _lock_generation_account(db, user)
        saved = find_custom_cooking_history(db, user.id, selection["set"])
        if saved is not None:
            return _custom_recipe_response(saved.recipe_data, selection, saved.id)
        history_id = _insert_validated_history(db, user.id, request, final_output)
        notice = history_save_notification(db, user.id, history_id) if history_id is not None else None
        return _custom_recipe_response(final_output, selection, history_id, notice)
    finally:
        db.close()


# The checker (allergen_kg/match.py) scans ONLY recipe["adjusted_ingredients"]; steps and
# safety_warning are never checked, so the wording must not forbid the words there.
_LLM_FORBIDDEN_KEY = "วัตถุดิบหรือส่วนประกอบที่ต้องหลีกเลี่ยงใน adjusted_ingredients"
_LLM_FORBIDDEN_SUFFIX = (" — ใน adjusted_ingredients ให้ตรวจตามตัวตนและส่วนประกอบ ไม่ใช่ตัวอักษรที่ซ้อนกัน "
                         "เช่น ปลาหมึกไม่ใช่ปลา, eggplant ไม่ใช่ egg, แป้งข้าวเจ้าไม่ใช่แป้งสาลี "
                         "แต่ส่วนประกอบอื่นบนบรรทัดยังต้องตรวจ ห้ามใช้คำว่าไม่มีเพื่อซ่อนส่วนประกอบที่ทราบ "
                         "ถ้าจำเป็นต้องระบุการไม่มีส่วนผสม ให้ใช้หมายเหตุชัดเจน เช่น (ไม่มีนมวัว) "
                         "ส่วน safety_warning และขั้นตอนการทำ (instructions) "
                         "ยังกล่าวถึงเรื่องอาการแพ้ได้ตามปกติ")


def build_llm_prefs(user_prefs, resolved_blocks):
    """Prefs as shown to the generator: restrictions plus the shared matching policy.

    These are ingredient/composition restrictions, not unconditional substrings.
    Returns user_prefs itself when nothing is resolved;
    otherwise a NEW dict (user_prefs is never mutated; validation keeps using it).
    Pure: no DB access.
    """
    if not resolved_blocks or not isinstance(user_prefs, dict):
        return user_prefs
    terms = sorted({term for resolved in resolved_blocks.values() for term in resolved.terms})
    return {**user_prefs, _LLM_FORBIDDEN_KEY: ", ".join(terms) + _LLM_FORBIDDEN_SUFFIX}


async def get_personalization_for_request(
    db,
    user_id,
    *,
    recipe_name,
    ingredient_names,
    taste,
    user_prefs,
    resolved_blocks,
) -> PersonalizationContext | None:
    """Build request-scoped context without holding a transaction over remote work."""
    if os.getenv("PERSONALIZATION_ENABLED", "1") == "0":
        return None

    try:
        signal_count = count_embedded_signals(db, user_id)
    except Exception as error:
        try:
            db.rollback()
        except Exception:
            pass
        try:
            db.close()
        except Exception:
            pass
        logging.getLogger("personalization").warning(
            "[personalization] stage=count user_id=%s error=%s",
            user_id,
            type(error).__name__,
        )
        return None

    try:
        db.close()
    except Exception as error:
        try:
            db.rollback()
        except Exception:
            pass
        logging.getLogger("personalization").warning(
            "[personalization] stage=count_close user_id=%s error=%s",
            user_id,
            type(error).__name__,
        )
        return None
    if signal_count < 3:
        return None

    try:
        query = build_request_query(recipe_name, ingredient_names, taste)
        query_embedding = (await run_in_threadpool(embed_request_queries, [query]))[0]
    except Exception as error:
        logging.getLogger("personalization").warning(
            "[personalization] stage=query_embedding user_id=%s error=%s",
            user_id,
            type(error).__name__,
        )
        return None

    try:
        return build_personalization_context(
            db,
            user_id,
            query_embedding=query_embedding,
            user_prefs=user_prefs,
            resolved_blocks=resolved_blocks,
        )
    except Exception as error:
        try:
            db.rollback()
        except Exception:
            pass
        logging.getLogger("personalization").warning(
            "[personalization] stage=context user_id=%s error=%s",
            user_id,
            type(error).__name__,
        )
        return None
    finally:
        try:
            db.close()
        except Exception:
            pass


def build_allergy_exhaustion_message(ingredient_names, user_prefs, resolved_blocks):
    """Thai message for a retry loop that ran out on an allergy violation."""
    violating, has_uncertain = [], False
    for name in dict.fromkeys(ingredient_names):  # de-duplicate, keep order
        violation = find_allergy_violation({"adjusted_ingredients": [name]}, user_prefs, resolved_blocks)
        if violation is None:
            continue
        path = violation.path
        # path[-1] is the ingredient node that directly implies the allergen. Graph
        # node names can be English (e.g. "oyster"); the user-facing cause must be
        # Thai only, so those fall back to the allergen label.
        if violation.uncertain:
            has_uncertain = True
            cause = f"ยังยืนยันส่วนประกอบไม่ได้สำหรับผู้แพ้{ALLERGEN_LABELS[violation.allergen_key]}"
        elif violation.match_kind == "derived" and path and len(path) >= 2 and re.search(r"[A-Za-z]", path[-1]) is None:
            cause = f"มี{path[-1]}"
        elif violation.match_kind == "derived":
            cause = f"มี{ALLERGEN_LABELS[violation.allergen_key]}"
        else:
            cause = f"ตรงกับที่แพ้: {ALLERGEN_LABELS[violation.allergen_key]}"
        violating.append(f"{name} ({cause})")
    if violating:
        explanation = "ยังยืนยันความปลอดภัยของวัตถุดิบไม่ได้" if has_uncertain else "มีวัตถุดิบที่ขัดกับอาการแพ้ของคุณ"
        return (f"ไม่สามารถสร้างสูตรได้ เพราะ{explanation}: {', '.join(violating)} "
                "กรุณาลองเอาออกแล้วสร้างใหม่")
    return ("ไม่สามารถสร้างสูตรได้ เพราะหาสูตรที่ปลอดภัยกับอาการแพ้ของคุณไม่เจอ "
            "กรุณาลองเปลี่ยนวัตถุดิบแล้วสร้างใหม่")


def run_generation_with_validation(generate_fn, ingredients, ingredients_name_only, user_prefs,
                                   base_recipe, resolved_blocks, max_retries=3, llm_prefs=None,
                                   initial_feedback=None, selected_option=None, title_catalog=None):
    # llm_prefs is what the generator sees (defaults to user_prefs); validation
    # always uses user_prefs.
    if llm_prefs is None:
        llm_prefs = user_prefs
    attempts_log = []
    feedback = initial_feedback
    for attempt in range(1, max_retries + 1):
        print(f"Generation Attempt: {attempt}/{max_retries}")
        recipe = generate_fn(ingredients, llm_prefs, base_recipe, feedback=feedback)

        if isinstance(recipe, dict) and "error" in recipe:
            attempts_log.append({"attempt": attempt, "status": "error", "reason": recipe["error"]})
            print("Recipe generation failed: provider_error")
            return recipe, attempts_log

        result = validate_recipe(recipe, ingredients_name_only, user_prefs, resolved_blocks=resolved_blocks,
                                 diagnostics=selected_option is not None, title_catalog=title_catalog)
        if result["status"] == "pass" and selected_option is not None:
            mismatch = custom_cooking.check_selected_dish(recipe, selected_option, ingredients)
            if mismatch:
                code = {
                    "Keep recipe_name equal to the selected dish's English title.": "selected_title_mismatch",
                    "Declare and use all the selected dish's main ingredients.": "selected_ingredients_mismatch",
                    "Use the selected dish's cooking method for the main ingredients.": "selected_method_mismatch",
                }.get(mismatch, "selected_dish_mismatch")
                result = {"status": "fail", "reason": mismatch, "stage": "selected_dish", "reason_code": code}
        if result["status"] == "fail":
            feedback = result["reason"]
            attempts_log.append({"attempt": attempt, "status": "fail", "reason": feedback})
            print("Recipe rejected: validation_failed")
            if selected_option is not None:
                step = result.get("step")
                logging.getLogger("custom_cooking").warning(
                    "[Custom Cooking] validation attempt=%s stage=%s reason_code=%s%s",
                    attempt, result["stage"], result["reason_code"],
                    f" step={step}" if step is not None else "",
                )
        else:
            attempts_log.append({"attempt": attempt, "status": "pass", "reason": None})
            print("Recipe approved")
            return recipe, attempts_log
    return None, attempts_log


def allergy_preferences_error(preferences):
    if parse_allergy_preferences(preferences)[1]:
        return {
            "status": "error", "code": "allergy_preferences_ambiguous",
            "field": "preferences.allergies",
            "message": "กรุณาระบุอาหารที่แพ้ให้ชัดเจน หรือเลือกไม่มีอาการแพ้",
        }
    return None


class AllergyPreferencesRequest(BaseModel):
    preferences: Dict[str, str]


@app.post("/api/validate-allergy-preferences", dependencies=[Depends(verify_same_origin)])
def validate_allergy_preferences(request: AllergyPreferencesRequest, current_user: User = Depends(get_current_user)):
    # Pure preflight: preserve the mounted form and its values on input errors.
    return allergy_preferences_error(request.preferences) or {"status": "success"}


class NutritionTargetRequest(BaseModel):
    protein_target_g_per_serving: Annotated[float, Field(strict=True, gt=0, allow_inf_nan=False)] | None = None
    nutrition_targets: Annotated[dict[TargetKey, NutritionBounds], Field(min_length=1)] | None = None

    @field_validator("protein_target_g_per_serving")
    @classmethod
    def _protein_target_precision(cls, value):
        if value is not None and round(value, 1) != value:
            raise ValueError("Protein target must have at most one decimal place")
        return value


    @model_validator(mode="after")
    def _single_target_format(self):
        if self.nutrition_targets is not None and self.protein_target_g_per_serving is not None:
            raise ValueError("Use either nutrition bounds or the legacy protein target")
        return self


class GenerateRecipeTextRequest(NutritionTargetRequest):
    recipe: Dict[str, Any]
    ingredients: List[Any]
    preferences: Dict[str, str]
    base_recipe_revision: Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)] | None = None


class CustomCookingIngredient(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=200, strict=True)
    fridge_ingredient_id: int = Field(strict=True, ge=1, le=2_147_483_647)
    fridge_binding_revision: str | None = Field(default=None, max_length=128)


class CustomCookingOptionsRequest(NutritionTargetRequest):
    model_config = ConfigDict(extra="forbid")
    ingredients: list[CustomCookingIngredient] = Field(min_length=1)
    preferences: dict[str, str]
    locale: Literal["th", "en"]


class CustomCookingRecipeRequest(CustomCookingOptionsRequest):
    selection_token: str = Field(min_length=1, max_length=8192)


def _selected_fridge_bindings(db, user_id, items, names, *, resolve_aliases=False):
    selected = [(index, item) for index, item in enumerate(items)
                if isinstance(item, dict) and "fridge_ingredient_id" in item]
    if not selected:
        return {}, None, names
    ids = [item["fridge_ingredient_id"] for _, item in selected]
    if any(type(item_id) is not int or not 1 <= item_id <= 2_147_483_647 for item_id in ids):
        return {}, "fridge_selection_stale", names
    try:
        rows = load_owned_fridge_items(db, user_id, ids)
        catalog_ids = {identity for row in rows.values()
                       if (identity := getattr(row, "catalog_ingredient_id", None)) is not None}
        catalog_entries_by_id = {entry.id: entry for entry in db.scalars(
            select(CatalogIngredient).where(CatalogIngredient.id.in_(catalog_ids))
        )} if catalog_ids else {}
        fallback_refs = unique_catalog_references(
            db, [row.name for row in rows.values() if getattr(row, "catalog_ingredient_id", None) is None]
        ) if resolve_aliases else {}
        owned = {}
        for item_id, row in rows.items():
            name = row.name.strip()
            binding = barcode_binding(row)
            label = manual_label(row)
            source = nutrition_source(row)
            fallback = None
            if binding and not binding["active"]:
                fallback = "product_relink_required"
            elif binding is None and label is None and row.nutrition_data:
                fallback = "product_legacy_basis"
            entry = catalog_entries_by_id.get(getattr(row, "catalog_ingredient_id", None))
            reference = (entry.name, entry.nutrition_id) if entry is not None else None
            if reference is None and getattr(row, "catalog_ingredient_id", None) is None:
                reference = fallback_refs.get(catalog_key(name))
            canonical_name, nutrition_id = reference or (name, None)
            if source == "catalog" and (entry is None or entry.status != "active"):
                nutrition_id = None
            context = FridgeNutritionContext(barcode=binding, fallback=fallback, manual_label=label, item_name=name,
                                             catalog_name=canonical_name if reference else None, nutrition_id=nutrition_id,
                                             source_mode=source)
            owned[item_id] = (name, canonical_name, nutrition_binding_revision(row), context)
    finally:
        db.close()
    canonical_names = list(names)
    for index, item in selected:
        snapshot = owned.get(item["fridge_ingredient_id"])
        if snapshot is None or snapshot[0] != names[index]:
            return {}, "fridge_selection_stale", names
        _, canonical_name, revision, _ = snapshot
        if item.get("fridge_binding_revision") != revision:
            return {}, "fridge_selection_stale", names
        canonical_names[index] = canonical_name
    identities = [ingredient_identity(name) for name in canonical_names]
    counts = Counter(identities)
    bindings = {}
    for index, item in selected:
        identity = identities[index]
        if counts[identity] != 1:
            return {}, "fridge_selection_conflict", names
        _, _, _, context = owned[item["fridge_ingredient_id"]]
        bindings[identity] = context
    return bindings, None, canonical_names


def _bind_menu_references(db, base_recipe, selected, bindings):
    """Use only the reloaded published rows. Never infer a binding from a submitted ID."""
    counts = Counter(ingredient_identity(name) for name in selected)
    slots = {}
    for slot in base_recipe.get("ingredients", []):
        if not isinstance(slot, dict) or not slot.get("catalog_ingredient_id"):
            continue
        key = ingredient_identity(slot["name"])
        if counts[key] == 1 and key not in bindings:
            slots.setdefault(key, set()).add(slot["catalog_ingredient_id"])
    ids = {next(iter(group)) for group in slots.values() if len(group) == 1}
    if not ids:
        return
    try:
        for entry in db.scalars(select(CatalogIngredient).where(CatalogIngredient.id.in_(ids))):
            key = ingredient_identity(entry.name)
            if slots.get(key) == {entry.id} and entry.nutrition_id is not None:
                bindings[key] = FridgeNutritionContext(catalog_name=entry.name, nutrition_id=entry.nutrition_id)
    finally:
        db.close()


def _evaluate_generated_recipe(final_output, ingredients_list_for_llm, fridge_bindings, protein_target, bounds):
    # (rev 3) final_output may be a caller-owned object in some code
    # paths -- copy before mutating so this never corrupts shared state.
    final_output = public_recipe(final_output)
    final_output.pop("nutrition_target_results", None)

    # Only evaluate a candidate after it passes recipe validation.
    llm_estimated_nutrition = final_output.get("nutrition")
    target_result = None
    nutrition_result = None
    if protein_target is not None:
        target_result = {
            "target_g_per_serving": protein_target,
            "computed_g_per_serving": None,
            "difference_g_per_serving": None,
            "status": "insufficient_data",
        }
        final_output["protein_target_result"] = target_result
    try:
        adjusted_ingredients = final_output.get("adjusted_ingredients", [])
        nutrition_options = {"target_keys": tuple(bounds)} if bounds else {}
        if fridge_bindings:
            nutrition_options["fridge_context"] = {
                raw: fridge_bindings[identity]
                for raw in adjusted_ingredients
                if (identity := parse_ingredient_declaration(raw, ingredients_list_for_llm)[0]) in fridge_bindings
            }
        selected_sources = any(context.source_mode for context in nutrition_options.get("fridge_context", {}).values())
        if selected_sources:
            final_output["nutrition_uses_selected_sources"] = True
        # Named nutrition_db so it never shadows the request-scoped `db`
        # parameter that save_generate_history uses below.
        nutrition_db = SessionLocal()
        try:
            nutrition_result = compute_recipe_nutrition(
                db=nutrition_db,
                adjusted_ingredients=adjusted_ingredients,
                instructions=final_output.get("instructions", []),
                servings=final_output.get("servings", 1),
                llm_estimator=NutritionLLMEstimator(),
                **nutrition_options,
            )
        finally:
            nutrition_db.close()

        final_output["llm_estimated_nutrition"] = llm_estimated_nutrition
        final_output["computed_nutrition"] = nutrition_result.nutrition
        if nutrition_result.ingredient_evidence:
            final_output["nutrition_ingredient_evidence"] = nutrition_result.ingredient_evidence
        if nutrition_result.partially_estimated:
            # `nutrition` keeps the LLM's original guess -- do not
            # overwrite it with a partially-estimated computed value
            # (design spec: "never let a partially-estimated number pass
            # as fully grounded"). The computed value is still exposed
            # separately as `computed_nutrition`.
            final_output["nutrition_partially_estimated"] = True
            if selected_sources:
                final_output["nutrition"] = nutrition_result.nutrition
            print(f"[Nutrition Engine] partially_estimated; reasons={len(nutrition_result.partially_estimated_reasons)}")
        else:
            # Sanity bound on the COMPUTED result -- log and flag only,
            # never retried (a computation bug is not the LLM's mistake
            # to fix, see design spec). A failed bound means the value
            # is not trustworthy as grounded, so it is treated exactly
            # like the partially-estimated branch above: flag it, and
            # leave `nutrition` as the LLM's guess.
            computed_calories = nutrition_result.nutrition.get("calories", 0)
            if computed_calories is not None and (computed_calories < 0 or computed_calories > 3000):
                print("[Nutrition Engine] sanity_check_failed")
                final_output["nutrition_partially_estimated"] = True
                if selected_sources:
                    final_output["nutrition"] = None
            else:
                final_output["nutrition"] = nutrition_result.nutrition
                final_output["nutrition_partially_estimated"] = False
        if target_result is not None and nutrition_result.protein_status != "insufficient_data":
            computed = nutrition_result.nutrition
            calories = computed.get("calories")
            protein = computed.get("protein_g")
            if (computed.get("basis") == "per_serving" and protein is not None
                    and (calories is None or 0 <= calories <= 3000)):
                target_result.update(
                    computed_g_per_serving=protein,
                    difference_g_per_serving=round(protein - protein_target, 1),
                    status=nutrition_result.protein_status,
                )
    except Exception as e:
        nutrition_result = None
        print(f"[Nutrition Engine] calculation_failed: {type(e).__name__}")
        if final_output.get("nutrition_uses_selected_sources"):
            final_output["nutrition"] = None
        final_output["llm_estimated_nutrition"] = llm_estimated_nutrition
        final_output["nutrition_partially_estimated"] = True
    if bounds:
        final_output["nutrition_target_results"] = compare_targets(bounds, nutrition_result)
    return final_output


def _fridge_generation_error(code):
    message = (
        "มีวัตถุดิบชื่อเดียวกัน กรุณาเลือกแหล่งเดียวต่อวัตถุดิบ"
        if code == "fridge_selection_conflict"
        else "รายการใน My Fridge เปลี่ยนไป กรุณาเลือกวัตถุดิบอีกครั้ง"
    )
    return {"status": "error", "code": code, "message": message}


def _generation_preferences(preferences):
    return {key: value for key, value in preferences.items() if key != _PERSONALIZATION_CONTEXT_KEY}


def _apply_nutrition_targets(llm_prefs, request):
    if request.nutrition_targets:
        return {**llm_prefs, "เป้าหมายโภชนาการ": target_instructions(request.nutrition_targets)}
    if request.protein_target_g_per_serving is not None:
        return {**llm_prefs, "เป้าหมายโปรตีน": f"พยายามให้ได้ {request.protein_target_g_per_serving} กรัมต่อหนึ่งเสิร์ฟ"}
    return llm_prefs


@app.post("/api/custom-cooking/menu-options", dependencies=[Depends(verify_same_origin)])
async def request_custom_cooking_options(
    request: CustomCookingOptionsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_id, session_version = current_user.id, current_user.session_version
    db.close()
    preferences = _generation_preferences(request.preferences)
    preference_error = allergy_preferences_error(preferences)
    if preference_error:
        return preference_error
    ingredients = [item.model_dump() for item in request.ingredients]
    _, fridge_error, names = _selected_fridge_bindings(db, user_id, ingredients, ingredient_names(ingredients))
    if fridge_error:
        return _fridge_generation_error(fridge_error)
    resolved_blocks = resolve_blocks_for_request(preferences)
    if not allergy_blocks_ready(preferences, resolved_blocks):
        return {"status": "error", "code": "allergy_validation_unavailable"}
    llm_prefs = _apply_nutrition_targets(build_llm_prefs(preferences, resolved_blocks), request)
    try:
        options = await run_in_threadpool(
            custom_cooking.suggest_options, client, names, preferences,
            resolved_blocks, llm_prefs, request.locale,
        )
    except Exception as exc:
        _print_safe(f"[Custom Cooking] menu options failed: {type(exc).__name__}")
        return {"status": "error", "code": "menu_options_unavailable"}
    try:
        images = custom_cooking.option_images(db, options)
    finally:
        db.close()
    return {"status": "success", "data": {"options": custom_cooking.public_options(
        options, images, user_id, session_version, custom_cooking.input_fingerprint(request),
    )}}


@app.post("/api/custom-cooking/recipes", dependencies=[Depends(verify_same_origin)])
async def generate_custom_cooking_recipe(
    request: CustomCookingRecipeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    selection, error = custom_cooking.read_selection(
        request.selection_token, current_user.id, current_user.session_version,
        custom_cooking.input_fingerprint(request),
    )
    if error:
        return {"status": "error", "code": error}
    option = selection["option"]
    generation_request = GenerateRecipeTextRequest(
        recipe={
            "name": option["canonical_name"],
            "main_ingredients": option["main_ingredients"],
            "method": option["method"],
        },
        ingredients=[item.model_dump() for item in request.ingredients],
        preferences=request.preferences,
        protein_target_g_per_serving=request.protein_target_g_per_serving,
        nutrition_targets=request.nutrition_targets,
    )
    return await _generate_recipe_text(generation_request, current_user, db, selection=selection)


# Generate recipe text from a base recipe and user ingredients.
@app.post("/api/generate-recipe-text", dependencies=[Depends(verify_same_origin)])
async def generate_recipe_text(
    request: GenerateRecipeTextRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await _generate_recipe_text(request, current_user, db)


async def _generate_recipe_text(request, current_user, db, *, selection=None):
    # get_current_user's lookup began a transaction on this Session; end it now
    # so no connection sits idle-in-transaction across the LLM calls. The
    # Session is reused later by the history write (a fresh transaction).
    user_id = current_user.id
    db.close()
    try:
        user_prefs = _generation_preferences(request.preferences)
        preference_error = allergy_preferences_error(user_prefs)
        if preference_error:
            return preference_error
        ingredients_list_for_llm = ingredient_names(request.ingredients)
        fridge_bindings, fridge_error, ingredients_list_for_llm = _selected_fridge_bindings(
            db, user_id, request.ingredients, ingredients_list_for_llm,
            resolve_aliases=request.base_recipe_revision is not None,
        )
        if fridge_error:
            return _fridge_generation_error(fridge_error)
        ingredients_name_only = [name.lower() for name in ingredients_list_for_llm]
        
        base_recipe = load_generation_base(db, request.recipe, request.base_recipe_revision)
        if request.recipe.get("id") is not None:
            _bind_menu_references(db, base_recipe, ingredients_list_for_llm, fridge_bindings)
        
        print(f"[Recipe] generation started; ingredients={len(ingredients_list_for_llm)}")

        resolved_blocks = resolve_blocks_for_request(user_prefs)
        if not allergy_blocks_ready(user_prefs, resolved_blocks):
            return {
                "status": "error", "code": "allergy_validation_unavailable",
                "message": "ระบบตรวจสอบสารก่อภูมิแพ้ยังไม่พร้อม จึงยังสร้างสูตรไม่ได้ กรุณาลองใหม่ภายหลัง",
            }
        selection_args = {}
        if selection is not None:
            try:
                saved = find_custom_cooking_history(db, user_id, selection["set"])
                if saved is not None:
                    return _custom_recipe_response(saved.recipe_data, selection, saved.id)
                selection_args = {
                    "selected_option": selection["option"],
                    "title_catalog": catalog_title_index(recipe_title_catalog_names(db)),
                }
            finally:
                db.close()
        personalization = await get_personalization_for_request(
            db,
            current_user.id,
            recipe_name=base_recipe.get("name", ""),
            ingredient_names=ingredients_list_for_llm,
            taste=user_prefs.get("taste", ""),
            user_prefs=user_prefs,
            resolved_blocks=resolved_blocks,
        )
        protein_target = request.protein_target_g_per_serving
        nutrition_targets = request.nutrition_targets
        llm_prefs = _apply_nutrition_targets(build_llm_prefs(user_prefs, resolved_blocks), request)
        if personalization is not None:
            llm_prefs = {
                **llm_prefs,
                _PERSONALIZATION_CONTEXT_KEY: personalization.prompt_block,
            }
        if selection is not None:
            option = selection["option"]
            llm_prefs = {**llm_prefs, "เมนูที่ผู้ใช้เลือก": (
                f"Keep recipe_name exactly '{option['canonical_name']}' and use these main ingredients "
                f"and method in the actual recipe: {option['main_ingredients']}, {option['method']}. "
                "ก่อนส่ง JSON ให้ตรวจว่าวัตถุดิบที่ต้องปรุงสุกทุกตัวอยู่ใน ingredients ของขั้นปรุงจริงก่อนเสิร์ฟ "
                "ถ้าเติมไข่ดิบลงในน้ำซุป ให้มีขั้น boil หรือ simmer ต่อ โดยใส่รหัสไข่ใน ingredients "
                "ขั้น add, beat หรือ heat อย่างเดียวไม่นับว่าปรุงสุก "
                "ถ้าใช้ fry หรือ stir_fry ให้ประกาศน้ำมันใน adjusted_ingredients "
                "และใช้รหัสน้ำมันชนิดเดียวกันใน ingredients ของขั้น heat ก่อนผัดหรือทอด "
                "หรือใส่รหัสน้ำมันพร้อมรหัสอาหารใน ingredients ของขั้นผัดหรือทอดนั้น "
                "ก่อนอุ่นน้ำมันรอบใหม่ให้ใช้ set_aside ระบุอาหารที่ตักออกจากกระทะ "
                "เมนูต้มและนึ่งใช้น้ำมันเฉพาะเมื่อสูตรต้องใช้จริง"
            )}
        generate = call_agentic_llm if selection is None else partial(call_agentic_llm, diagnostics=True)
        final_output, attempts_log = run_generation_with_validation(
            generate,
            ingredients_list_for_llm,
            ingredients_name_only,
            user_prefs,
            base_recipe,
            resolved_blocks,
            llm_prefs=llm_prefs,
            **selection_args,
        )

        if not final_output:
             last_reason = (attempts_log[-1].get("reason") or "") if attempts_log else ""
             if last_reason.startswith("Allergy violation:"):
                 return {"status": "error", "message": build_allergy_exhaustion_message(
                     ingredients_list_for_llm, user_prefs, resolved_blocks)}
             return {"status": "error", "message": "ไม่สามารถสร้างสูตรที่ผ่านการตรวจสอบได้ กรุณาลองใหม่อีกครั้งหรือเปลี่ยนวัตถุดิบ"}
        elif isinstance(final_output, dict) and "error" in final_output:
             return {"status": "error", "message": final_output["error"]}

        final_output = _evaluate_generated_recipe(
            final_output, ingredients_list_for_llm, fridge_bindings, protein_target, nutrition_targets,
        )
        if nutrition_targets and final_output["nutrition_target_results"]["status"] == "outside":
            original_result = final_output["nutrition_target_results"]
            try:
                candidate, _ = run_generation_with_validation(
                    generate, ingredients_list_for_llm, ingredients_name_only, user_prefs,
                    base_recipe, resolved_blocks, max_retries=1, llm_prefs=llm_prefs,
                    initial_feedback=nutrition_retry_feedback(original_result, final_output["adjusted_ingredients"]),
                    **selection_args,
                )
                if candidate and "error" not in candidate:
                    candidate = _evaluate_generated_recipe(
                        candidate, ingredients_list_for_llm, fridge_bindings, None, nutrition_targets,
                    )
                    if (candidate.get("servings") == final_output.get("servings")
                            and improves_targets(original_result, candidate["nutrition_target_results"])):
                        final_output = candidate
            except Exception as exc:
                print(f"[Nutrition Engine] retry_failed: {type(exc).__name__}")

        print("[4] Recipe generation completed")

        db.close()
        personalization_metadata = {
            "applied": personalization is not None,
            "positives": personalization.positives if personalization is not None else 0,
            "negatives": personalization.negatives if personalization is not None else 0,
        }
        if selection is not None:
            option = selection["option"]
            final_output = {
                **final_output,
                "display_name": option["name"],
                "image_url": option["image_url"],
                "personalization": personalization_metadata,
                CUSTOM_COOKING_SET_FIELD: selection["set"],
                CUSTOM_COOKING_OPTION_FIELD: option["id"],
            }
            return await run_in_threadpool(_save_custom_recipe, db, current_user, request, final_output, selection)

        history_id, notice = await run_in_threadpool(save_generation_result, db, current_user, request, final_output)
        return {
            "status": "success",
            "notification": notice,
            "data": {
                **final_output,
                "history_id": history_id,
                "personalization": personalization_metadata,
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        if selection is not None:
            _print_safe(f"[Custom Cooking] recipe failed: {type(e).__name__}")
            return {"status": "error", "code": "menu_recipe_unavailable"}
        return {"status": "error", "message": str(e)}

class RegisterRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=72)


# Prepare a registration; account/session creation requires mailbox proof.
@app.post(
    "/api/auth/register",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(verify_same_origin)],
)
async def register(request: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    email = request.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=400, detail="Invalid email")
    if len(request.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    if len(request.password.encode("utf-8")) > 72:
        raise HTTPException(400, "Password must be at most 72 bytes")
    try:
        row, token, code = registration.prepare_registration(db, email, request.password)
        await run_in_threadpool(send_otp_email, row.email, code, purpose="registration")
        db.commit()
        response.headers["Cache-Control"] = "no-store"
        return {"status": "success", "data": {"registration_token": token, "email": email}}
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logging.error("registration preparation/delivery failed: %s", type(exc).__name__)
        raise HTTPException(503, "Could not send registration code") from None


class RegistrationTokenRequest(BaseModel):
    registration_token: str = Field(min_length=40, max_length=100)


class RegistrationVerifyRequest(RegistrationTokenRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")


@app.post("/api/auth/resend-registration", dependencies=[Depends(verify_same_origin)])
async def resend_registration(request: RegistrationTokenRequest, db: Session = Depends(get_db)):
    try:
        row, code = registration.prepare_resend(db, request.registration_token)
        await run_in_threadpool(send_otp_email, row.email, code, purpose="registration")
        db.commit()
        return {"status": "success"}
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        logging.error("registration resend failed: %s", type(exc).__name__)
        raise HTTPException(503, "Could not send registration code") from None


@app.post("/api/auth/verify-registration", dependencies=[Depends(verify_same_origin)])
async def verify_registration(request: RegistrationVerifyRequest, response: Response, db: Session = Depends(get_db)):
    try:
        user = registration.verify_registration(db, request.registration_token, request.code)
        access_token = create_access_token(user.id, user.session_version)
        refresh_token = create_refresh_token(user.id, user.session_version)
        db.add(RefreshToken(
            user_id=user.id, token_hash=hash_token(refresh_token),
            expires_at=datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        ))
        payload = user_payload(user)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(400, "Email already registered") from None
    except Exception as exc:
        db.rollback()
        logging.error("registration activation failed: %s", type(exc).__name__)
        raise HTTPException(503, "Could not create account") from None
    set_auth_cookies(response, access_token, refresh_token)
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success", "data": payload}


class ForgotPasswordRequest(BaseModel):
    email: str


_GENERIC_FORGOT_PASSWORD_RESPONSE = {
    "status": "success",
    "message": "If that email exists, a code has been sent.",
}


@app.post("/api/auth/forgot-password", dependencies=[Depends(verify_same_origin)])
async def forgot_password(request: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = request.email.strip().lower()
    user = db.query(User).filter_by(email=email).first()
    if user is None:
        return _GENERIC_FORGOT_PASSWORD_RESPONSE

    try:
        # Serialize requests for one account without making duplicates wait
        # behind the SMTP-held transaction. PostgreSQL raises immediately;
        # the generic response keeps the account-existence signal unchanged.
        # ponytail: this holds one user-row lock during SMTP; use a durable
        # delivery reservation/worker only if OTP throughput grows.
        db.query(User).filter_by(id=user.id).with_for_update(nowait=True).one()
        if otp.get_recent_otp_request(db, user.id, otp.RESEND_COOLDOWN_SECONDS) is not None:
            db.rollback()
            return _GENERIC_FORGOT_PASSWORD_RESPONSE
        _row, code = otp.create_otp_for_user(db, user.id)
    except Exception as exc:
        db.rollback()
        logging.error(
            "forgot-password: OTP prepare failed for user_id=%s error_type=%s",
            user.id,
            type(exc).__name__,
        )
        return _GENERIC_FORGOT_PASSWORD_RESPONSE

    try:
        await run_in_threadpool(send_otp_email, email, code)
    except Exception as exc:
        db.rollback()
        logging.error(
            "forgot-password: OTP delivery unconfirmed for user_id=%s error_type=%s",
            user.id,
            type(exc).__name__,
        )
        return _GENERIC_FORGOT_PASSWORD_RESPONSE

    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        logging.error(
            "forgot-password: OTP commit failed for user_id=%s error_type=%s",
            user.id,
            type(exc).__name__,
        )
        return _GENERIC_FORGOT_PASSWORD_RESPONSE
    return _GENERIC_FORGOT_PASSWORD_RESPONSE


class VerifyOtpRequest(BaseModel):
    email: str
    code: str


def _generic_verify_otp_error() -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={"status": "error", "message": "Invalid or expired code"},
    )


@app.post("/api/auth/verify-otp", dependencies=[Depends(verify_same_origin)])
def verify_otp(request: VerifyOtpRequest, db: Session = Depends(get_db)):
    email = request.email.strip().lower()
    user = db.query(User).filter_by(email=email).first()
    if user is None:
        return _generic_verify_otp_error()

    ticket = otp.attempt_verify_otp(db, user.id, request.code)
    if ticket is None:
        return _generic_verify_otp_error()

    return {"status": "success", "data": {"reset_ticket": ticket}}


class ResetPasswordRequest(BaseModel):
    reset_ticket: str
    new_password: str


@app.post("/api/auth/reset-password", dependencies=[Depends(verify_same_origin)])
def reset_password(request: ResetPasswordRequest, db: Session = Depends(get_db)):
    # NOTE: JSONResponse with {"status": "error", ...}, not raise HTTPException —
    # same generic-error response shape convention verify_otp uses above, so
    # error bodies stay consistent across the password-reset flow.
    if len(request.new_password) < 8:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "message": "Password must be at least 8 characters"},
        )

    user_id = otp.consume_reset_ticket(db, request.reset_ticket)
    if user_id is None:
        return JSONResponse(
            status_code=400,
            content={"status": "error", "message": "Invalid or expired reset link"},
        )

    # otp.consume_reset_ticket deliberately does not commit (it only flushes
    # its UPDATE, or rolls back and returns None on failure) — the ticket
    # consumption, password update, and refresh-token revocation below must
    # all commit together in one transaction so a failure partway through
    # never leaves a burned ticket with the old password still active, or a
    # changed password with old sessions still valid.
    # Match suspension/refresh: lock the user before updating refresh rows.
    user = db.get(User, user_id, with_for_update=True)
    user.hashed_password = hash_password(request.new_password)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()
    return {"status": "success"}


# login — OAuth2 password flow (form fields: username, password); username holds the email
@app.post("/api/auth/login", dependencies=[Depends(verify_same_origin)])
def login(
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    email = form_data.username.strip().lower()
    user = db.query(User).filter_by(email=email).with_for_update().first()
    if user is None or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password")

    check_account_session(db, user, user.session_version)
    access_token = create_access_token(user.id, user.session_version)
    refresh_token = create_refresh_token(user.id, user.session_version)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(refresh_token),
            expires_at=datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        )
    )
    db.commit()
    set_auth_cookies(response, access_token, refresh_token)
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success", "data": user_payload(user)}


@app.post("/api/auth/refresh", dependencies=[Depends(verify_same_origin)])
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    raw_refresh = request.cookies.get("refresh_token")
    try:
        result = rotate_refresh_token(db, raw_refresh) if raw_refresh else None
    except HTTPException as error:
        error_response = JSONResponse(status_code=error.status_code, content={"detail": error.detail})
        clear_auth_cookies(error_response)
        error_response.headers["Cache-Control"] = "no-store"
        return error_response
    if result is None:
        # NOTE: must return a fresh JSONResponse here, not raise HTTPException.
        # FastAPI only merges the injected `response` parameter's headers into
        # the final response when the handler returns normally — when it raises,
        # Starlette's exception middleware builds a brand-new response and any
        # Set-Cookie headers already set on `response` (e.g. by clear_auth_cookies)
        # are silently discarded. Constructing+returning the response ourselves
        # is the only way the cleared cookies actually reach the client.
        error_response = JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={"detail": "Invalid or expired refresh token"},
        )
        clear_auth_cookies(error_response)
        error_response.headers["Cache-Control"] = "no-store"
        return error_response

    new_access, new_refresh = result
    set_auth_cookies(response, new_access, new_refresh)
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success"}


@app.post("/api/auth/logout", dependencies=[Depends(verify_same_origin)])
async def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    raw_refresh = request.cookies.get("refresh_token")
    if raw_refresh:
        try:
            revoke_refresh_token(db, raw_refresh)
        except Exception:
            logging.exception("logout: failed to revoke refresh token")
            db.rollback()
            # Same reason as /refresh's 401 path above: raising HTTPException
            # here would discard clear_auth_cookies' Set-Cookie headers because
            # Starlette builds a fresh response for raised exceptions instead of
            # merging headers already set on the injected `response` object.
            error_response = JSONResponse(
                status_code=500,
                content={"detail": "Logout failed, please try again"},
            )
            clear_auth_cookies(error_response)
            error_response.headers["Cache-Control"] = "no-store"
            return error_response
    clear_auth_cookies(response)
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success"}


# current authenticated user, resolved from the access-token cookie
@app.get("/api/auth/me")
async def read_current_user(response: Response, current_user: User = Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success", "data": user_payload(current_user)}


@app.put("/api/user-profile", dependencies=[Depends(verify_same_origin)])
async def update_user_profile(
    response: Response,
    display_name: str = Form(...),
    avatar_action: Literal["keep", "replace", "remove"] = Form("keep"),
    avatar: UploadFile | None = File(None),
    age: str | None = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        name = validate_display_name(display_name)
        updated_age = parse_profile_age(age) if age is not None else None
        if (avatar_action == "replace") != (avatar is not None):
            raise ProfileValidationError("profile_image_action_invalid")
        normalized = None
        if avatar is not None:
            raw = bytearray()
            while chunk := await avatar.read(64 * 1024):
                raw.extend(chunk)
                if len(raw) > MAX_UPLOAD_BYTES:
                    raise ProfileValidationError("profile_image_too_large", 413)
            normalized = await run_in_threadpool(normalize_avatar, bytes(raw))
        if age is not None:
            pref = _preferences_for_update(db, current_user.id)
            pref.age = updated_age
        current_user.display_name = name
        if avatar_action != "keep":
            current_user.avatar_bytes = normalized
        db.commit()
        db.refresh(current_user)
        response.headers["Cache-Control"] = "no-store"
        return {"status": "success", "data": user_payload(current_user)}
    except ProfileValidationError as error:
        db.rollback()
        return JSONResponse(status_code=error.status, content={"status": "error", "code": error.code})
    except Exception:
        db.rollback()
        logging.error("profile: save failed")
        return JSONResponse(status_code=500, content={"status": "error", "code": "profile_save_failed"})
    finally:
        if avatar is not None:
            await avatar.close()


class ProfileLanguageUpdate(BaseModel):
    model_config = {"extra": "forbid"}
    locale: Literal["th", "en"]


@app.patch("/api/user-profile/language", dependencies=[Depends(verify_same_origin)])
def update_profile_language(
    body: ProfileLanguageUpdate,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        current_user.locale = body.locale
        db.commit()
        db.refresh(current_user)
        response.headers["Cache-Control"] = "no-store"
        return {"status": "success", "data": user_payload(current_user)}
    except Exception:
        db.rollback()
        return JSONResponse(status_code=500, content={"status": "error", "code": "profile_save_failed"})


@app.get("/api/user-profile/avatar")
def read_profile_avatar(current_user: User = Depends(get_current_user)):
    private_headers = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    if not current_user.has_avatar:
        return Response(status_code=404, headers=private_headers)
    return Response(content=current_user.avatar_bytes, media_type="image/jpeg", headers=private_headers)


class UserPreferenceUpdate(BaseModel):
    age: int | None = None
    cuisine_preferences: list[str] = []
    dietary_restrictions: list[str] = []
    equipment: list[str] = []
    cooking_frequency: str | None = None
    cooking_goals: list[str] = []


def _serialize_preferences(pref: UserPreference) -> dict:
    return {
        "age": pref.age,
        "cuisine_preferences": pref.cuisine_preferences,
        "dietary_restrictions": pref.dietary_restrictions,
        "equipment": pref.equipment,
        "cooking_frequency": pref.cooking_frequency,
        "cooking_goals": pref.cooking_goals,
    }


def _preferences_for_update(db: Session, user_id: int) -> UserPreference:
    # Serialize the profile and preferences writers even when there is no preferences row yet.
    db.get(User, user_id, with_for_update=True, populate_existing=True)
    pref = db.get(UserPreference, user_id)
    if pref is None:
        pref = UserPreference(user_id=user_id)
        db.add(pref)
    return pref


# real per-user preferences (onboarding quiz + Profile edits) — real auth
# from the start, no dev-bridge, since nothing pre-existing depends on it
@app.get("/api/user-preferences")
async def get_user_preferences(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    pref = db.get(UserPreference, current_user.id)
    return {"status": "success", "data": _serialize_preferences(pref) if pref else None}


@app.put("/api/user-preferences", dependencies=[Depends(verify_same_origin)])
async def put_user_preferences(
    request: UserPreferenceUpdate,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pref = _preferences_for_update(db, current_user.id)
    if "age" in request.model_fields_set and request.age != pref.age:
        try:
            validate_profile_age(request.age)
        except ProfileValidationError as error:
            raise HTTPException(status_code=400, detail=error.code) from error
        pref.age = request.age
    pref.cuisine_preferences = request.cuisine_preferences
    pref.dietary_restrictions = request.dietary_restrictions
    pref.equipment = request.equipment
    pref.cooking_frequency = request.cooking_frequency
    pref.cooking_goals = request.cooking_goals
    db.commit()
    db.refresh(pref)
    response.headers["Cache-Control"] = "no-store"
    return {"status": "success", "data": _serialize_preferences(pref)}


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
