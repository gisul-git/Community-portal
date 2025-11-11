from pydantic import BaseModel, EmailStr
from typing import List, Optional
from datetime import datetime

class UserIn(BaseModel):
    email: EmailStr
    password: str
    role: Optional[str] = None  # Optional - login endpoints determine role from database

class TrainerSignup(BaseModel):
    email: EmailStr
    password: str
    name: str

class ResumeParseResult(BaseModel):
    name: Optional[str]
    email: Optional[str]
    skills: List[str] = []
    experience_years: Optional[float]
    education: Optional[str]
    certifications: List[str] = []
    raw_text: Optional[str]
    uploaded_at: datetime = datetime.utcnow()
