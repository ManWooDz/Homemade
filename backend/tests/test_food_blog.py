import os
import unittest
from io import BytesIO
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database.db import get_db
from database.models import Base, FoodBlogHome, User
from main import app


def sample_image():
    buffer = BytesIO()
    Image.new("RGB", (32, 20), "salmon").save(buffer, format="PNG")
    return buffer.getvalue()


class FoodBlogTests(unittest.TestCase):
    admin_path = "/api/admin/food-blog"
    public_path = "/api/food-blog"
    origin = {"Origin": "http://127.0.0.1:5173"}

    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine)

        def session():
            with Session(self.engine) as db:
                yield db

        with Session(self.engine) as db:
            db.add_all([User(id=1, email="admin@example.test"), User(id=2, email="reader@example.test")])
            db.add(FoodBlogHome(id=1))
            db.commit()

        self.enterContext(patch.dict(app.dependency_overrides, {get_db: session}))
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1"}))
        self.admin = self.device(1)
        self.reader = self.device(2)
        self.anon = self.device(None)

    def device(self, user_id):
        client = TestClient(app)
        self.addCleanup(client.close)
        if user_id:
            client.cookies.set("access_token", create_access_token(user_id))
        return client

    def admin_call(self, method, suffix, **params):
        return self.admin.request(method, self.admin_path + suffix, headers=self.origin, **params)

    def category(self, name):
        response = self.admin_call("POST", "/categories", json={"name": name})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["data"]

    def image(self):
        response = self.admin_call("POST", "/images", files={"file": ("cover.png", sample_image(), "image/png")})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["data"]

    def article(self, title):
        response = self.admin_call("POST", "/articles", json={"title": title})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["data"]

    def save(self, article, category_id, title, *, cover_id=None, banner_id=None):
        response = self.admin_call("PUT", f"/articles/{article['id']}/draft", json={
            "expected_draft_version": article["draft_version"], "title": title, "body": "Line one\n\nLine two",
            "category_id": category_id, "cover_id": cover_id, "banner_id": banner_id,
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["data"]

    def publish(self, article):
        response = self.admin_call("POST", f"/articles/{article['id']}/publish", json={
            "expected_version": article["version"], "expected_draft_version": article["draft_version"],
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["data"]

    def published(self, category_id, title):
        return self.publish(self.save(self.article(title), category_id, title))

    def public(self, suffix, **params):
        return self.reader.get(self.public_path + suffix, **params)

    def test_draft_does_not_change_published_title_body_or_assets(self):
        category = self.category("Storage")
        cover, banner = self.image(), self.image()
        article = self.article("Fixture article")
        relative = f"/articles/{article['id']}"
        private_path = self.public_path + f"/images/{cover['id']}"
        self.assertEqual(self.public(relative).status_code, 404)
        self.assertEqual(self.public("/home").json()["data"], [])
        draft = self.save(article, category["id"], "Published title", cover_id=cover["id"])
        self.assertEqual(self.reader.get(private_path).status_code, 404)
        current = self.publish(draft)
        response = self.public(relative)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(response.json()["data"]["title"], "Published title")
        self.assertEqual(response.json()["data"]["body"], "Line one\n\nLine two")
        self.assertEqual(self.reader.get(private_path).headers["content-type"], "image/jpeg")
        self.assertIsNone(self.public("/home").json()["data"][0]["banner_url"])
        saved = self.save(current, category["id"], "Future title", banner_id=banner["id"])
        self.assertEqual(self.public(relative).json()["data"]["title"], "Published title")
        self.assertEqual(self.public(f"/images/{banner['id']}").status_code, 404)
        self.assertEqual(self.admin_call("POST", relative + "/publish", json={
            "expected_version": saved["version"], "expected_draft_version": current["draft_version"],
        }).status_code, 409)
        latest = self.publish(saved)
        self.assertEqual(self.public(relative).json()["data"]["title"], "Future title")
        self.assertEqual(self.reader.get(private_path).status_code, 404)
        self.assertEqual(self.public(f"/images/{banner['id']}").status_code, 200)
        result = self.admin_call("POST", relative + "/hide", json={"expected_version": latest["version"]})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(self.public(relative).status_code, 404)
        self.assertEqual(self.public("/home").json()["data"], [])
        self.assertEqual(self.public(f"/images/{banner['id']}").status_code, 404)

    def test_home_preserves_order_cap_versions_and_fallback(self):
        category = self.category("Tips")
        ids = [self.published(category["id"], f"Tip {i}")["id"] for i in range(6)]
        self.assertEqual([item["id"] for item in self.public("/home").json()["data"]], ids[-1:])
        home = self.admin_call("GET", "/home").json()["data"]
        save = lambda articles, version=home["version"]: self.admin_call("PUT", "/home", json={
            "expected_version": version, "article_ids": articles,
        })
        self.assertEqual(save(ids).status_code, 422)
        self.assertEqual(save([ids[0], ids[0]]).status_code, 422)
        chosen = ids[1:][::-1]
        result = save(chosen)
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual([item["id"] for item in self.public("/home").json()["data"]], chosen)
        self.assertEqual(save([]).status_code, 409)
        hidden = self.admin_call("GET", f"/articles/{chosen[1]}").json()["data"]
        self.assertEqual(self.admin_call("POST", f"/articles/{hidden['id']}/hide", json={
            "expected_version": hidden["version"],
        }).status_code, 200)
        after = self.admin_call("GET", "/home").json()["data"]
        self.assertEqual(after["article_ids"], [i for i in chosen if i != hidden["id"]])
        self.assertEqual(save([], after["version"]).status_code, 200)
        self.assertEqual([item["id"] for item in self.public("/home").json()["data"]], ids[-1:])

    def test_title_and_category_filters_and_pagination(self):
        storage = self.category("Storage")
        other = self.category("Other")
        first = self.published(storage["id"], "Store leafy greens")
        self.published(other["id"], "Cook leafy greens")
        latest = self.published(storage["id"], "Leafy greens again")
        self.article("Leafy greens in a draft")
        params = {"category_id": storage["id"], "q": "LEAFY", "limit": 1}
        page = self.public("/articles", params=params).json()["data"]
        self.assertEqual([item["id"] for item in page["items"]], [latest["id"]])
        next_page = self.public("/articles", params={**params, "cursor": page["next_cursor"]}).json()["data"]
        self.assertEqual([item["id"] for item in next_page["items"]], [first["id"]])
        self.assertIsNone(next_page["next_cursor"])
        self.assertEqual(self.public("/articles", params={"cursor": "not-a-cursor"}).status_code, 422)

    def test_authorization_category_duplicates_and_invalid_uploads(self):
        self.assertEqual(self.anon.get(self.admin_path + "/articles").status_code, 401)
        self.assertEqual(self.reader.get(self.admin_path + "/articles").status_code, 403)
        self.assertEqual(self.admin.post(self.admin_path + "/articles", json={"title": "No origin"}).status_code, 403)
        category = self.category("Storage")
        self.assertEqual(self.admin_call("POST", "/categories", json={"name": " STORAGE "}).status_code, 409)
        updated = self.admin_call("PATCH", f"/categories/{category['id']}", json={
            "name": "Pantry", "expected_version": category["version"],
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(self.admin_call("PATCH", f"/categories/{category['id']}", json={
            "name": "Fridge", "expected_version": category["version"],
        }).status_code, 409)
        response = self.admin_call("POST", "/images", files={"file": ("cover.svg", b"<svg/>", "image/svg+xml")})
        self.assertEqual(response.status_code, 422, response.text)
