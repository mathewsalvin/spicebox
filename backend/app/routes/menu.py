from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import FoodItem
from ..serializers import serialize_food_item

router = APIRouter(prefix="/api/menu", tags=["menu"])


@router.get("")
def get_menu(
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    includeInactive: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    q = db.query(FoodItem)
    if not includeInactive:
        q = q.filter(FoodItem.isActive.is_(True))
    if category and category != "ALL":
        q = q.filter(FoodItem.category == category)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(or_(FoodItem.name.ilike(term), FoodItem.description.ilike(term)))

    items = q.order_by(FoodItem.category.asc(), FoodItem.name.asc()).all()
    return {"items": [serialize_food_item(i) for i in items]}
