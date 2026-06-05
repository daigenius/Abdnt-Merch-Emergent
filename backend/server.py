"""Abundant Merchandise — FastAPI backend.

Routes:
- /api/auth/*       JWT auth (cookie-based)
- /api/products     Catalog (list, detail, categories)
- /api/admin/*      Admin product CRUD
"""
import logging
import math
import os
import re
from pathlib import Path
from typing import Optional, List

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from auth_utils import (  # noqa: E402
    ACCESS_COOKIE,
    REFRESH_COOKIE,
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user_payload,
    hash_password,
    require_admin,
    set_auth_cookies,
    verify_password,
)
from models import (  # noqa: E402
    Category,
    Product,
    ProductCreate,
    ProductListResponse,
    ProductUpdate,
    UserCreate,
    UserLogin,
    UserPublic,
)

# ----------------------------- App / DB -----------------------------
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

app = FastAPI(title="Abundant Merchandise API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("abundant")

CATEGORIES = [
    {"slug": "home-garden", "name": "Home & Garden", "image": "https://images.unsplash.com/photo-1724582586529-62622e50c0b3"},
    {"slug": "electronics", "name": "Electronics", "image": "https://images.pexels.com/photos/705164/computer-laptop-work-place-camera-705164.jpeg"},
    {"slug": "fashion", "name": "Fashion", "image": "https://images.pexels.com/photos/13158675/pexels-photo-13158675.jpeg"},
    {"slug": "beauty", "name": "Beauty", "image": "https://images.pexels.com/photos/7256102/pexels-photo-7256102.jpeg"},
    {"slug": "sports", "name": "Sports & Outdoors", "image": "https://images.pexels.com/photos/6740821/pexels-photo-6740821.jpeg"},
    {"slug": "tools", "name": "Tools & Hardware", "image": "https://images.pexels.com/photos/220639/pexels-photo-220639.jpeg"},
    {"slug": "toys", "name": "Toys & Kids", "image": "https://images.pexels.com/photos/3661193/pexels-photo-3661193.jpeg"},
    {"slug": "office", "name": "Office & Stationery", "image": "https://images.pexels.com/photos/5872176/pexels-photo-5872176.jpeg"},
]


# ----------------------------- Helpers -----------------------------
def strip_mongo(doc: dict) -> dict:
    if not doc:
        return doc
    doc.pop("_id", None)
    return doc


# ----------------------------- Health -----------------------------
@api.get("/")
async def root():
    return {"message": "Abundant Merchandise API", "status": "ok"}


# ----------------------------- Auth -----------------------------
@api.post("/auth/register", response_model=UserPublic)
async def register(payload: UserCreate, response: Response):
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user = {
        "id": __import__("uuid").uuid4().hex,
        "email": payload.email.lower(),
        "name": payload.name.strip(),
        "password_hash": hash_password(payload.password),
        "role": "customer",
        "created_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
    }
    await db.users.insert_one(user)
    access = create_access_token(user["id"], user["email"], user["role"])
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    return UserPublic(**user)


@api.post("/auth/login", response_model=UserPublic)
async def login(payload: UserLogin, response: Response):
    user = await db.users.find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    access = create_access_token(user["id"], user["email"], user["role"])
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    return UserPublic(**strip_mongo(user))


@api.post("/auth/logout")
async def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@api.get("/auth/me", response_model=UserPublic)
async def me(payload: dict = Depends(get_current_user_payload)):
    user = await db.users.find_one({"id": payload["sub"]})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return UserPublic(**strip_mongo(user))


@api.post("/auth/refresh", response_model=UserPublic)
async def refresh_token_endpoint(response: Response, request_refresh: Optional[str] = None):
    # Reads refresh cookie via Request; handled by extracting from cookies header
    from fastapi import Request as _Req  # noqa
    raise HTTPException(status_code=501, detail="Refresh endpoint not used in this build")


# ----------------------------- Categories -----------------------------
@api.get("/categories", response_model=List[Category])
async def list_categories():
    out: List[Category] = []
    for c in CATEGORIES:
        count = await db.products.count_documents({"category": c["slug"]})
        out.append(Category(slug=c["slug"], name=c["name"], image=c["image"], count=count))
    return out


# ----------------------------- Products -----------------------------
@api.get("/products", response_model=ProductListResponse)
async def list_products(
    q: Optional[str] = Query(None, description="Search query"),
    category: Optional[str] = None,
    brand: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    on_sale: Optional[bool] = None,
    featured: Optional[bool] = None,
    sort: str = Query("newest", description="newest|price_asc|price_desc|rating|popular"),
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=96),
):
    query: dict = {}
    if category:
        query["category"] = category
    if brand:
        query["brand"] = brand
    if featured is not None:
        query["featured"] = featured
    if on_sale:
        query["sale_price"] = {"$ne": None, "$gt": 0}
    if min_price is not None or max_price is not None:
        price_q = {}
        if min_price is not None:
            price_q["$gte"] = min_price
        if max_price is not None:
            price_q["$lte"] = max_price
        query["price"] = price_q
    if q:
        regex = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [
            {"title": regex},
            {"description": regex},
            {"brand": regex},
            {"tags": regex},
        ]

    sort_map = {
        "newest": [("created_at", -1)],
        "price_asc": [("price", 1)],
        "price_desc": [("price", -1)],
        "rating": [("rating", -1), ("review_count", -1)],
        "popular": [("review_count", -1)],
    }
    sort_spec = sort_map.get(sort, sort_map["newest"])

    total = await db.products.count_documents(query)
    cursor = db.products.find(query, {"_id": 0}).sort(sort_spec).skip((page - 1) * page_size).limit(page_size)
    items = [Product(**doc) async for doc in cursor]
    pages = max(1, math.ceil(total / page_size))
    return ProductListResponse(items=items, total=total, page=page, page_size=page_size, pages=pages)


@api.get("/products/{product_id}", response_model=Product)
async def get_product(product_id: str):
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Product not found")
    return Product(**doc)


@api.get("/brands", response_model=List[str])
async def list_brands(category: Optional[str] = None):
    match = {"category": category} if category else {}
    brands = await db.products.distinct("brand", match)
    return sorted([b for b in brands if b])


# ----------------------------- Admin -----------------------------
@api.get("/admin/products", response_model=ProductListResponse)
async def admin_list_products(
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    _: dict = Depends(require_admin),
):
    query: dict = {}
    if q:
        regex = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"title": regex}, {"sku": regex}, {"brand": regex}]
    total = await db.products.count_documents(query)
    cursor = db.products.find(query, {"_id": 0}).sort([("created_at", -1)]).skip((page - 1) * page_size).limit(page_size)
    items = [Product(**doc) async for doc in cursor]
    pages = max(1, math.ceil(total / page_size))
    return ProductListResponse(items=items, total=total, page=page, page_size=page_size, pages=pages)


@api.post("/admin/products", response_model=Product)
async def admin_create_product(payload: ProductCreate, _: dict = Depends(require_admin)):
    product = Product(**payload.model_dump())
    await db.products.insert_one(product.model_dump())
    return product


@api.put("/admin/products/{product_id}", response_model=Product)
async def admin_update_product(product_id: str, payload: ProductUpdate, _: dict = Depends(require_admin)):
    update = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    if not update:
        raise HTTPException(status_code=400, detail="No fields to update")
    update["updated_at"] = __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat()
    result = await db.products.update_one({"id": product_id}, {"$set": update})
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    doc = await db.products.find_one({"id": product_id}, {"_id": 0})
    return Product(**doc)


@api.delete("/admin/products/{product_id}")
async def admin_delete_product(product_id: str, _: dict = Depends(require_admin)):
    result = await db.products.delete_one({"id": product_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"ok": True}


@api.get("/admin/stats")
async def admin_stats(_: dict = Depends(require_admin)):
    total_products = await db.products.count_documents({})
    total_users = await db.users.count_documents({})
    out_of_stock = await db.products.count_documents({"stock_quantity": {"$lte": 0}})
    on_sale = await db.products.count_documents({"sale_price": {"$ne": None, "$gt": 0}})
    return {
        "products": total_products,
        "users": total_users,
        "out_of_stock": out_of_stock,
        "on_sale": on_sale,
    }


# ----------------------------- Mount -----------------------------
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def on_startup():
    # Indexes
    await db.users.create_index("email", unique=True)
    await db.products.create_index("id", unique=True)
    await db.products.create_index("category")
    await db.products.create_index("sku")
    # Seed admin if missing
    admin_email = os.environ.get("ADMIN_EMAIL", "").lower()
    admin_password = os.environ.get("ADMIN_PASSWORD", "")
    if admin_email and admin_password:
        existing = await db.users.find_one({"email": admin_email})
        if not existing:
            from datetime import datetime as _dt, timezone as _tz
            import uuid as _u
            await db.users.insert_one(
                {
                    "id": _u.uuid4().hex,
                    "email": admin_email,
                    "name": "Admin",
                    "password_hash": hash_password(admin_password),
                    "role": "admin",
                    "created_at": _dt.now(_tz.utc).isoformat(),
                }
            )
            logger.info("Seeded admin user %s", admin_email)


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
