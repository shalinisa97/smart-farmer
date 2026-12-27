from pydantic import BaseModel, Field


class ChatMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=1200)
    session_id: str | None = Field(None, max_length=40)
