import re

from pydantic import BaseModel, EmailStr, Field, field_validator

_DIGITS = re.compile(r"\D")


def normalize_phone(value: str) -> str:
    digits = _DIGITS.sub("", str(value or ""))
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    return digits


def _check_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"\d", value):
        raise ValueError("Password must include at least one letter and one number.")
    return value


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=8, max_length=128)
    state: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    village: str = Field(min_length=1, max_length=120)

    @field_validator("full_name", "state", "district", "village")
    @classmethod
    def _strip_text(cls, v: str) -> str:
        v = re.sub(r"\s+", " ", str(v or "")).strip()
        if not v:
            raise ValueError("This field is required.")
        return v

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        digits = normalize_phone(v)
        if not re.fullmatch(r"[6-9]\d{9}", digits):
            raise ValueError("Enter a valid 10-digit Indian mobile number.")
        return digits

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        return _check_password(v)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ProfileUpdateIn(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    phone: str | None = None
    state: str | None = None
    district: str | None = None
    village: str | None = Field(None, min_length=1, max_length=120)

    @field_validator("full_name", "state", "district", "village")
    @classmethod
    def _strip_text(cls, v):
        if v is None:
            return None
        v = re.sub(r"\s+", " ", str(v)).strip()
        if not v:
            raise ValueError("This field cannot be empty.")
        return v

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        if v is None:
            return None
        digits = normalize_phone(v)
        if not re.fullmatch(r"[6-9]\d{9}", digits):
            raise ValueError("Enter a valid 10-digit Indian mobile number.")
        return digits


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _password(cls, v: str) -> str:
        return _check_password(v)
