"""Backend tests for Abundant Merchandise."""
import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://shop-abundant-demo.preview.emergentagent.com").rstrip("/")
# Read frontend env if available
try:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL"):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
except Exception:
    pass

ADMIN_EMAIL = "admin@abundantmerchandise.com"
ADMIN_PASSWORD = "Admin@123"
CUSTOMER_EMAIL = "user@demo.com"
CUSTOMER_PASSWORD = "User@123"


# ----------------------------- Fixtures -----------------------------
@pytest.fixture(scope="module")
def anon():
    return requests.Session()


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    if r.status_code != 200:
        pytest.skip(f"Admin login failed: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="module")
def customer_session():
    s = requests.Session()
    r = s.post(f"{BASE_URL}/api/auth/login", json={"email": CUSTOMER_EMAIL, "password": CUSTOMER_PASSWORD})
    if r.status_code != 200:
        # Try to register
        r = s.post(f"{BASE_URL}/api/auth/register", json={"email": CUSTOMER_EMAIL, "name": "Demo User", "password": CUSTOMER_PASSWORD})
        if r.status_code != 200:
            # Email may already exist with diff pwd
            pytest.skip(f"Customer login/register failed: {r.status_code} {r.text}")
    return s


# ----------------------------- Health -----------------------------
class TestHealth:
    def test_root(self, anon):
        r = anon.get(f"{BASE_URL}/api/")
        assert r.status_code == 200
        assert r.json().get("status") == "ok"


# ----------------------------- Auth -----------------------------
class TestAuth:
    def test_login_admin(self):
        s = requests.Session()
        r = s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["email"] == ADMIN_EMAIL
        assert data["role"] == "admin"
        # Cookie set
        cookies = s.cookies.get_dict()
        assert "access_token" in cookies or "refresh_token" in cookies

    def test_login_invalid(self, anon):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_me_unauthenticated(self):
        r = requests.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 401

    def test_me_authenticated(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json()["role"] == "admin"

    def test_register_and_duplicate(self):
        s = requests.Session()
        email = f"test_{uuid.uuid4().hex[:8]}@test.com"
        r = s.post(f"{BASE_URL}/api/auth/register", json={"email": email, "name": "Test", "password": "Passw0rd!"})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["email"] == email
        assert data["role"] == "customer"
        # Duplicate
        r2 = requests.post(f"{BASE_URL}/api/auth/register", json={"email": email, "name": "Test", "password": "Passw0rd!"})
        assert r2.status_code == 400

    def test_logout(self, admin_session):
        # Create separate session to not impact others
        s = requests.Session()
        s.post(f"{BASE_URL}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        assert s.get(f"{BASE_URL}/api/auth/me").status_code == 200
        r = s.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200
        # After logout, the cookie should be cleared
        s.cookies.clear()
        assert s.get(f"{BASE_URL}/api/auth/me").status_code == 401


# ----------------------------- Categories -----------------------------
class TestCategories:
    def test_list(self, anon):
        r = anon.get(f"{BASE_URL}/api/categories")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        assert len(data) >= 4
        for c in data:
            assert "slug" in c and "name" in c and "count" in c


# ----------------------------- Products -----------------------------
class TestProducts:
    def test_list_default(self, anon):
        r = anon.get(f"{BASE_URL}/api/products")
        assert r.status_code == 200
        d = r.json()
        for k in ("items", "total", "page", "pages"):
            assert k in d
        assert d["total"] > 0
        assert len(d["items"]) > 0
        first = d["items"][0]
        for k in ("id", "title", "price", "category", "images", "stock_quantity", "fulfillment_type", "brand"):
            assert k in first

    def test_filter_category(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"category": "electronics", "page_size": 5})
        assert r.status_code == 200
        d = r.json()
        assert all(p["category"] == "electronics" for p in d["items"])

    def test_filter_price_and_sort(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"min_price": 10, "max_price": 100, "sort": "price_asc", "page_size": 10})
        assert r.status_code == 200
        items = r.json()["items"]
        prices = [p["price"] for p in items]
        assert prices == sorted(prices)
        assert all(10 <= p <= 100 for p in prices)

    def test_search_q(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"q": "a", "page_size": 5})
        assert r.status_code == 200
        assert r.json()["total"] >= 0

    def test_on_sale_filter(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"on_sale": "true", "page_size": 10})
        assert r.status_code == 200
        for p in r.json()["items"]:
            assert p.get("sale_price") is not None and p["sale_price"] > 0

    def test_pagination(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"page": 1, "page_size": 5})
        assert r.status_code == 200
        d = r.json()
        assert d["page"] == 1
        assert len(d["items"]) <= 5

    def test_get_single(self, anon):
        r = anon.get(f"{BASE_URL}/api/products", params={"page_size": 1})
        pid = r.json()["items"][0]["id"]
        r2 = anon.get(f"{BASE_URL}/api/products/{pid}")
        assert r2.status_code == 200
        assert r2.json()["id"] == pid

    def test_get_404(self, anon):
        r = anon.get(f"{BASE_URL}/api/products/does-not-exist")
        assert r.status_code == 404


# ----------------------------- Admin -----------------------------
class TestAdmin:
    def test_admin_list_unauth(self):
        r = requests.get(f"{BASE_URL}/api/admin/products")
        assert r.status_code == 401

    def test_admin_list_forbidden_customer(self, customer_session):
        r = customer_session.get(f"{BASE_URL}/api/admin/products")
        assert r.status_code == 403

    def test_admin_stats(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/stats")
        assert r.status_code == 200
        d = r.json()
        for k in ("products", "users", "out_of_stock", "on_sale"):
            assert k in d
        assert d["products"] > 0

    def test_admin_list_products(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/admin/products", params={"page_size": 5})
        assert r.status_code == 200
        assert "items" in r.json()

    def test_admin_crud(self, admin_session):
        # CREATE
        sku = f"TEST-{uuid.uuid4().hex[:8]}"
        payload = {
            "title": "TEST Product",
            "description": "test desc",
            "price": 99.99,
            "sale_price": None,
            "sku": sku,
            "brand": "TestBrand",
            "category": "electronics",
            "tags": ["test"],
            "fulfillment_type": "warehouse",
            "stock_quantity": 10,
            "images": ["https://example.com/x.jpg"],
            "specs": {"a": "b"},
            "featured": False,
        }
        r = admin_session.post(f"{BASE_URL}/api/admin/products", json=payload)
        assert r.status_code == 200, r.text
        product = r.json()
        pid = product["id"]
        assert product["sku"] == sku
        assert product["price"] == 99.99

        # GET back
        r2 = admin_session.get(f"{BASE_URL}/api/products/{pid}")
        assert r2.status_code == 200
        assert r2.json()["sku"] == sku

        # UPDATE
        r3 = admin_session.put(f"{BASE_URL}/api/admin/products/{pid}", json={"price": 49.5, "stock_quantity": 50})
        assert r3.status_code == 200
        assert r3.json()["price"] == 49.5
        assert r3.json()["stock_quantity"] == 50

        # Verify persisted
        r4 = admin_session.get(f"{BASE_URL}/api/products/{pid}")
        assert r4.json()["price"] == 49.5

        # DELETE
        r5 = admin_session.delete(f"{BASE_URL}/api/admin/products/{pid}")
        assert r5.status_code == 200

        # 404 now
        r6 = admin_session.get(f"{BASE_URL}/api/products/{pid}")
        assert r6.status_code == 404
