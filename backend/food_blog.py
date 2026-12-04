"""Editorial drafts and the currently published Food Blog."""
from datetime import datetime, timezone
from io import BytesIO
from typing import Annotated, Literal
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, load_only

from admin_accounts import MAX_DATABASE_ID, require_admin
from csrf import verify_same_origin
from database.db import get_db
from database.models import FoodBlogArticle as Article, FoodBlogCategory as Category, FoodBlogHome, FoodBlogImage
from user_profile import MAX_UPLOAD_BYTES

router = APIRouter()
admin = APIRouter(prefix="/api/admin/food-blog", dependencies=[Depends(require_admin)])
public = APIRouter(prefix="/api/food-blog")
same_origin = [Depends(verify_same_origin)]

RecordID = Annotated[int, Path(ge=1, le=MAX_DATABASE_ID)]
QueryID = Annotated[int | None, Query(ge=1, le=MAX_DATABASE_ID)]
PositiveInt = Annotated[int, Field(strict=True, ge=1, le=MAX_DATABASE_ID)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160, pattern=r"^[^\x00]*$")]
SearchTerm = Annotated[str, Query(max_length=160, pattern=r"^[^\x00]*$")]
PageSize = Annotated[int, Query(ge=1, le=100)]
ArticleStatus = Literal["draft", "published", "hidden"]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CategoryName(Payload):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=r"^[^\x00]*$")]


class RenameCategory(CategoryName):
    expected_version: PositiveInt


class ArticleTitle(Payload):
    title: Title


class DraftSave(ArticleTitle):
    expected_draft_version: PositiveInt
    body: Annotated[str, StringConstraints(strip_whitespace=True, max_length=12000, pattern=r"^[^\x00]*$")]
    category_id: PositiveInt | None
    cover_id: PositiveInt | None
    banner_id: PositiveInt | None


class VersionedChange(Payload):
    expected_version: PositiveInt


class Publish(VersionedChange):
    expected_draft_version: PositiveInt


class HomeSelection(VersionedChange):
    article_ids: Annotated[list[PositiveInt], Field(max_length=5)]

    @field_validator("article_ids")
    @classmethod
    def unique_articles(cls, ids):
        if len(set(ids)) != len(ids):
            raise ValueError("Home articles must be unique")
        return ids


def success(data):
    return {"status": "success", "data": data}


def iso_timestamp(value):
    if value is not None:
        return value.replace(tzinfo=value.tzinfo or timezone.utc).astimezone(timezone.utc).isoformat()
    return None


def check_version(actual, expected):
    if actual != expected:
        raise HTTPException(409, "Food Blog data changed. Reload and try again.")


def admin_article(db, article_id, *, lock=False):
    article = db.get(Article, article_id, populate_existing=lock, with_for_update=lock)
    if article is None:
        raise HTTPException(404, "Article not found")
    return article


def category_details(category):
    return {"id": category.id, "name": category.name, "version": category.version}


def category_summary(category_id, name):
    return {"id": category_id, "name": name} if category_id is not None else None


def admin_image_url(image_id):
    return f"/api/admin/food-blog/images/{image_id}" if image_id is not None else None


def public_image_url(image_id):
    return f"/api/food-blog/images/{image_id}" if image_id is not None else None


def editor_revision(article, prefix):
    cover_id = getattr(article, f"{prefix}_cover_id")
    banner_id = getattr(article, f"{prefix}_banner_id")
    return {
        "title": getattr(article, f"{prefix}_title"),
        "body": getattr(article, f"{prefix}_body"),
        "category_id": getattr(article, f"{prefix}_category_id"),
        "cover_id": cover_id,
        "banner_id": banner_id,
        "cover_url": admin_image_url(cover_id),
        "banner_url": admin_image_url(banner_id),
    }


def editor_article(article):
    published = None
    if article.published_at is not None:
        published = {**editor_revision(article, "published"), "published_at": iso_timestamp(article.published_at)}
    return {
        "id": article.id, "status": article.status, "version": article.version,
        "draft_version": article.draft_version, "draft": editor_revision(article, "draft"),
        "published": published,
    }


def commit_editor_article(db, article):
    db.flush()
    data = editor_article(article)
    db.commit()
    return success(data)


def publication(article, category_name):
    return {
        "id": article.id,
        "title": article.published_title,
        "category": category_summary(article.published_category_id, category_name),
        "cover_url": public_image_url(article.published_cover_id),
        "banner_url": public_image_url(article.published_banner_id),
        "published_at": iso_timestamp(article.published_at),
    }


def publication_query(*, body=False):
    fields = [
        Article.published_title, Article.published_category_id, Article.published_cover_id,
        Article.published_banner_id, Article.published_at,
    ]
    if body:
        fields.append(Article.published_body)
    return (select(Article, Category.name)
            .join(Category, Category.id == Article.published_category_id)
            .where(Article.status == "published").options(load_only(*fields)))


def home_config(db, *, lock=False, read_lock=False):
    return db.get(FoodBlogHome, 1, populate_existing=lock or read_lock,
                  with_for_update={"read": True} if read_lock else lock)


def selected_publications(db, ids):
    if not ids:
        return []
    rows = db.execute(publication_query().where(Article.id.in_(ids)))
    by_id = {article.id: publication(article, name) for article, name in rows}
    return [by_id[article_id] for article_id in ids if article_id in by_id]


@admin.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    categories = db.scalars(select(Category).order_by(Category.name, Category.id))
    return success([category_details(category) for category in categories])


def save_category(db, category, name):
    category.name = " ".join(name.split())
    category.name_key = unicodedata.normalize("NFKC", category.name).casefold()
    try:
        db.flush()
        data = category_details(category)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "A category with this name already exists") from error
    return success(data)


@admin.post("/categories", status_code=201, dependencies=same_origin)
def create_category(payload: CategoryName, db: Session = Depends(get_db)):
    category = Category()
    db.add(category)
    return save_category(db, category, payload.name)


@admin.patch("/categories/{category_id}", dependencies=same_origin)
def rename_category(category_id: RecordID, payload: RenameCategory, db: Session = Depends(get_db)):
    category = db.get(Category, category_id, populate_existing=True, with_for_update=True)
    if category is None:
        raise HTTPException(404, "Category not found")
    check_version(category.version, payload.expected_version)
    category.version += 1
    return save_category(db, category, payload.name)


@admin.get("/articles")
def list_admin_articles(
    q: SearchTerm = "", status: ArticleStatus | None = None, before_id: QueryID = None,
    limit: PageSize = 25, db: Session = Depends(get_db),
):
    is_published = Article.status == "published"
    query = (
        select(Article, Category.id, Category.name)
        .outerjoin(Category, or_(and_(is_published, Category.id == Article.published_category_id),
                                 and_(~is_published, Category.id == Article.draft_category_id)))
        .options(load_only(Article.status, Article.version, Article.draft_title,
                           Article.published_title, Article.published_at))
    )
    if q.strip():
        query = query.where(or_(Article.draft_title.icontains(q.strip(), autoescape=True),
                                Article.published_title.icontains(q.strip(), autoescape=True)))
    if status is not None:
        query = query.where(Article.status == status)
    if before_id is not None:
        query = query.where(Article.id < before_id)
    rows = db.execute(query.order_by(Article.id.desc()).limit(limit + 1)).all()
    items = [{
        "id": article.id, "status": article.status, "version": article.version,
        "title": article.published_title if article.status == "published" else article.draft_title,
        "draft_title": article.draft_title, "category": category_summary(category_id, name),
        "published_at": iso_timestamp(article.published_at),
    } for article, category_id, name in rows[:limit]]
    return success({"items": items, "next_before_id": items[-1]["id"] if len(rows) > limit else None})


@admin.post("/articles", status_code=201, dependencies=same_origin)
def create_article(payload: ArticleTitle, db: Session = Depends(get_db)):
    article = Article(draft_title=payload.title)
    db.add(article)
    return commit_editor_article(db, article)


@admin.get("/articles/{article_id}")
def read_admin_article(article_id: RecordID, db: Session = Depends(get_db)):
    return success(editor_article(admin_article(db, article_id)))


@admin.put("/articles/{article_id}/draft", dependencies=same_origin)
def save_draft(article_id: RecordID, payload: DraftSave, db: Session = Depends(get_db)):
    article = admin_article(db, article_id, lock=True)
    check_version(article.draft_version, payload.expected_draft_version)
    if payload.category_id is not None and db.get(Category, payload.category_id) is None:
        raise HTTPException(422, "Category not found")
    image_ids = {payload.cover_id, payload.banner_id} - {None}
    if image_ids and set(db.scalars(select(FoodBlogImage.id).where(FoodBlogImage.id.in_(image_ids)))) != image_ids:
        raise HTTPException(422, "Draft image not found")
    article.draft_title = payload.title
    article.draft_body = payload.body
    article.draft_category_id = payload.category_id
    article.draft_cover_id = payload.cover_id
    article.draft_banner_id = payload.banner_id
    article.draft_version += 1
    return commit_editor_article(db, article)


@admin.post("/articles/{article_id}/publish", dependencies=same_origin)
def publish_article(article_id: RecordID, payload: Publish, db: Session = Depends(get_db)):
    article = admin_article(db, article_id, lock=True)
    check_version(article.version, payload.expected_version)
    check_version(article.draft_version, payload.expected_draft_version)
    if not article.draft_body or article.draft_category_id is None:
        raise HTTPException(422, "Set a category and write the article before publishing")
    article.published_title = article.draft_title
    article.published_body = article.draft_body
    article.published_category_id = article.draft_category_id
    article.published_cover_id = article.draft_cover_id
    article.published_banner_id = article.draft_banner_id
    article.published_at = datetime.now(timezone.utc)
    article.status = "published"
    article.version += 1
    return commit_editor_article(db, article)


@admin.post("/articles/{article_id}/hide", dependencies=same_origin)
def hide_article(article_id: RecordID, payload: VersionedChange, db: Session = Depends(get_db)):
    # Hide and Home selection both lock Home before touching article rows.
    home = home_config(db, lock=True)
    article = admin_article(db, article_id, lock=True)
    check_version(article.version, payload.expected_version)
    if article.status != "published":
        raise HTTPException(409, "Only published articles can be hidden")
    article.status = "hidden"
    article.version += 1
    if article_id in home.article_ids:
        home.article_ids = [selected for selected in home.article_ids if selected != article_id]
        home.version += 1
    return commit_editor_article(db, article)


def home_editor_data(db, home):
    return {"version": home.version, "article_ids": home.article_ids, "items": selected_publications(db, home.article_ids)}


@admin.get("/home")
def read_admin_home(db: Session = Depends(get_db)):
    # Hold a shared lock so a hide cannot change the selection between the two reads.
    return success(home_editor_data(db, home_config(db, read_lock=True)))


@admin.put("/home", dependencies=same_origin)
def save_home(payload: HomeSelection, db: Session = Depends(get_db)):
    home = home_config(db, lock=True)
    check_version(home.version, payload.expected_version)
    if payload.article_ids:
        selected_ids = set(db.scalars(
            select(Article.id).where(Article.id.in_(payload.article_ids), Article.status == "published")
            .order_by(Article.id).with_for_update()
        ))
        if selected_ids != set(payload.article_ids):
            raise HTTPException(422, "All Home articles must be published")
    home.article_ids = payload.article_ids
    home.version += 1
    data = home_editor_data(db, home)
    db.commit()
    return success(data)


def normalized_image(raw):
    if not raw:
        raise HTTPException(422, "An image is required")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Image must be 5 MB or smaller")
    formats = ["JPEG", "PNG", "WEBP"]
    try:
        with Image.open(BytesIO(raw), formats=formats) as image:
            if image.width * image.height > 16_000_000 or getattr(image, "is_animated", False):
                raise HTTPException(422, "Image must be static and no larger than 16 megapixels")
            image.verify()
        with Image.open(BytesIO(raw), formats=formats) as image:
            resized = ImageOps.exif_transpose(image).convert("RGBA")
            resized.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            flattened = Image.new("RGB", resized.size, "white")
            flattened.paste(resized, mask=resized.getchannel("A"))
            output = BytesIO()
            flattened.save(output, format="JPEG", quality=87, optimize=True)
            return output.getvalue()
    except (Image.DecompressionBombError, OSError, SyntaxError, ValueError, OverflowError) as error:
        raise HTTPException(422, "Upload a valid JPEG, PNG or WebP image") from error


@admin.post("/images", status_code=201, dependencies=same_origin)
def upload_image(file: UploadFile, db: Session = Depends(get_db)):
    content = normalized_image(file.file.read(MAX_UPLOAD_BYTES + 1))
    if len(content) > 2 * 1024 * 1024:
        raise HTTPException(413, "Processed image is too large")
    image = FoodBlogImage(content=content)
    db.add(image)
    db.commit()
    return success({"id": image.id, "url": admin_image_url(image.id)})


def image_response(content):
    if content is None:
        raise HTTPException(404, "Image not found")
    return Response(content, media_type="image/jpeg")


@admin.get("/images/{image_id}")
def read_admin_image(image_id: RecordID, db: Session = Depends(get_db)):
    return image_response(db.scalar(select(FoodBlogImage.content).where(FoodBlogImage.id == image_id)))


@public.get("/images/{image_id}")
def read_public_image(image_id: RecordID, db: Session = Depends(get_db)):
    used_in_publication = select(Article.id).where(
        Article.status == "published", or_(Article.published_cover_id == image_id, Article.published_banner_id == image_id),
    ).exists()
    return image_response(db.scalar(select(FoodBlogImage.content).where(FoodBlogImage.id == image_id, used_in_publication)))


@public.get("/categories")
def list_public_categories(db: Session = Depends(get_db)):
    used_in_publication = select(Article.id).where(
        Article.status == "published", Article.published_category_id == Category.id,
    ).exists()
    rows = db.execute(select(Category.id, Category.name).where(used_in_publication).order_by(Category.name, Category.id))
    return success([category_summary(category_id, name) for category_id, name in rows])


def newest_first(query):
    return query.order_by(Article.published_at.desc(), Article.id.desc())


@public.get("/home")
def read_public_home(db: Session = Depends(get_db)):
    items = selected_publications(db, home_config(db).article_ids)
    if not items:
        latest = db.execute(newest_first(publication_query()).limit(1)).one_or_none()
        if latest is not None:
            items = [publication(*latest)]
    return success(items)


def parse_cursor(cursor):
    try:
        timestamp_text, article_id_text = cursor.split("/", 1)
        timestamp = datetime.fromisoformat(timestamp_text)
        article_id = int(article_id_text)
        if timestamp.tzinfo != timezone.utc or not 1 <= article_id <= MAX_DATABASE_ID:
            raise ValueError
        return timestamp, article_id
    except ValueError as error:
        raise HTTPException(422, "Invalid article cursor") from error


@public.get("/articles")
def list_public_articles(
    q: SearchTerm = "", category_id: QueryID = None, cursor: Annotated[str | None, Query(max_length=70)] = None,
    limit: PageSize = 25, db: Session = Depends(get_db),
):
    query = publication_query()
    if q.strip():
        query = query.where(Article.published_title.icontains(q.strip(), autoescape=True))
    if category_id is not None:
        query = query.where(Article.published_category_id == category_id)
    if cursor is not None:
        timestamp, article_id = parse_cursor(cursor)
        query = query.where(or_(Article.published_at < timestamp,
                                and_(Article.published_at == timestamp, Article.id < article_id)))
    rows = db.execute(newest_first(query).limit(limit + 1)).all()
    items = [publication(article, name) for article, name in rows[:limit]]
    next_cursor = None
    if len(rows) > limit:
        last = items[-1]
        next_cursor = f"{last['published_at']}/{last['id']}"
    return success({"items": items, "next_cursor": next_cursor})


@public.get("/articles/{article_id}")
def read_public_article(article_id: RecordID, db: Session = Depends(get_db)):
    row = db.execute(publication_query(body=True).where(Article.id == article_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Article not found")
    article, name = row
    return success({**publication(article, name), "body": article.published_body})


router.include_router(admin)
router.include_router(public)
