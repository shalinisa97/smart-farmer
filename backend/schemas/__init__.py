"""Pydantic request schemas for the Smart Farmer API."""
from backend.schemas.auth import LoginIn, PasswordChangeIn, ProfileUpdateIn, RegisterIn
from backend.schemas.chat import ChatMessageIn
from backend.schemas.crop import CompareIn, FarmerCropIn, FarmerCropUpdateIn, RecommendIn
from backend.schemas.farm import FarmIn, FarmLocationIn
from backend.schemas.market import AlertIn, AlertUpdateIn, ExpenseIn, ProfitCalcIn, SellingDecisionIn
from backend.schemas.tracking import GrowthRecordIn, GrowthRecordUpdateIn, TaskIn, TaskToggleIn

__all__ = [
    "RegisterIn", "LoginIn", "ProfileUpdateIn", "PasswordChangeIn",
    "FarmIn", "FarmLocationIn",
    "RecommendIn", "CompareIn", "FarmerCropIn", "FarmerCropUpdateIn",
    "GrowthRecordIn", "GrowthRecordUpdateIn", "TaskIn", "TaskToggleIn",
    "ExpenseIn", "ProfitCalcIn", "SellingDecisionIn", "AlertIn", "AlertUpdateIn",
    "ChatMessageIn",
]
