from fastapi import APIRouter, HTTPException, Body
from models import UserIn, TrainerSignup
from db import admin_users, trainer_profiles, admin_sessions
import bcrypt
from utils import create_jwt
import os
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()
router = APIRouter()
ADMIN_MAX_ACTIVE = int(os.getenv("ADMIN_MAX_ACTIVE", "3"))

def hash_password(password: str) -> str:
    
    password_bytes = password.encode('utf-8')
    if len(password_bytes) > 72:
        password_bytes = password_bytes[:72]
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password_bytes, salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    
    try:
        plain_bytes = plain_password.encode('utf-8')
        if len(plain_bytes) > 72:
            plain_bytes = plain_bytes[:72]
        hashed_bytes = hashed_password.encode('utf-8')
        result = bcrypt.checkpw(plain_bytes, hashed_bytes)
        if not result:
            print(f"Password verification failed")
        return result
    except Exception as e:
        print(f"Error in verify_password: {str(e)}")
        print(f"Hash type: {type(hashed_password)}, Hash value: {hashed_password[:50] if hashed_password else 'None'}...")
        return False

@router.post("/admin/login")
async def admin_login(user: UserIn):
    
    try:
        print(f"Admin login attempt for email: {user.email}")
        admin_user = await admin_users.find_one({"email": user.email})
        if not admin_user:
            print(f"Admin not found: {user.email}")
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        print(f"Admin found: {user.email}")
        
        if "password" not in admin_user:
            print(f"Password field missing for admin: {user.email}")
            raise HTTPException(status_code=500, detail="Admin record is corrupted - missing password")
        
        print(f"Password hash exists, length: {len(admin_user['password'])}")
        
        if not verify_password(user.password, admin_user["password"]):
            print(f"Password verification failed for admin: {user.email}")
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        print(f"Password verified successfully for: {user.email}")
        
        active_admins = await admin_sessions.distinct("admin_email", {"active": True})
        total_active = len(active_admins)
        
        if total_active >= ADMIN_MAX_ACTIVE:
            existing_session = await admin_sessions.find_one({
                "admin_email": admin_user["email"],
                "active": True
            })
            if not existing_session:
                raise HTTPException(status_code=403, detail=f"Maximum {ADMIN_MAX_ACTIVE} admin sessions allowed. Please wait for another admin to logout.")

        token = create_jwt({"email": admin_user["email"], "role": "admin"})
        await admin_sessions.update_many(
            {"admin_email": admin_user["email"], "active": True},
            {"$set": {"active": False}}
        )
        await admin_sessions.insert_one({
            "admin_email": admin_user["email"],
            "token": token,
            "active": True,
            "created_at": datetime.utcnow()
        })
        print(f"Admin login successful for: {user.email}")
        return {"access_token": token, "token_type": "bearer", "role": "admin"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error in admin_login: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

@router.post("/trainer/signup")
async def trainer_signup(signup: TrainerSignup):
    
    existing = await trainer_profiles.find_one({"email": signup.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    if len(signup.password.encode('utf-8')) > 72:
        raise HTTPException(status_code=400, detail="Password too long (max 72 bytes)")
    
    hashed = hash_password(signup.password)
    await trainer_profiles.insert_one({
        "email": signup.email,
        "password": hashed,
        "name": signup.name,
        "skills": [],
        "experience_years": None,
        "education": None,
        "certifications": [],
        "created_at": datetime.utcnow()
    })
    return {"status": "Trainer registered successfully"}

@router.post("/trainer/login")
async def trainer_login(user: UserIn):
    
    try:
        trainer = await trainer_profiles.find_one({"email": user.email})
        if not trainer:
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        if "password" not in trainer:
            raise HTTPException(status_code=500, detail="Trainer record is corrupted - missing password")
        
        if not verify_password(user.password, trainer["password"]):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        token = create_jwt({"email": trainer["email"], "role": "trainer"})
        return {"access_token": token, "token_type": "bearer", "role": "trainer"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error in trainer_login: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")

@router.post("/auth/logout")
async def logout(token: str = Body(...)):
    
    try:
        from utils import decode_jwt
        user = decode_jwt(token)
        if user.get("role") == "admin":
            await admin_sessions.update_many(
                {"token": token, "active": True},
                {"$set": {"active": False}}
            )
        return {"status": "Logged out successfully"}
    except:
        raise HTTPException(status_code=401, detail="Invalid token")
