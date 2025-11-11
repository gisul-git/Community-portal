from fastapi import FastAPI, UploadFile, File, Depends, HTTPException, Body, Header, Form
from fastapi.middleware.cors import CORSMiddleware
from celery_app import cel
from celery.result import AsyncResult
from tasks import bulk_import_task
from parse_service import parse_resume_text, parse_jd_text
from utils import decode_jwt
from auth import router as auth_router
from vector_store import (
    query_vector,
    get_cached_jd_results,
    store_cached_jd_results,
    cleanup_jd_cache,
    jd_text_hash,
)
from skill_domains import infer_skill_domains
import base64, os
import logging
from datetime import datetime
from typing import List, Dict, Any
from db import trainer_profiles, admin_users
from pydantic import BaseModel
import re
EMAIL_REGEX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

def extract_email_fallback(text: str) -> str | None:
    if not text:
        return None
    match = EMAIL_REGEX.search(text)
    if match:
        return match.group(0).strip().lower()
    return None

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

app.include_router(auth_router)

def get_user(authorization: str = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail="No token")
    _, _, token = authorization.partition(" ")
    try:
        return decode_jwt(token)
    except:
        raise HTTPException(status_code=401, detail="Invalid token")

def get_admin_user(user=Depends(get_user)):
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return user

def get_trainer_user(user=Depends(get_user)):
    if user.get("role") != "trainer":
        raise HTTPException(status_code=403, detail="Trainer access required")
    return user

@app.post("/admin/bulk_upload_start")
async def bulk_upload(files: list[UploadFile] = File(...), user=Depends(get_admin_user)):
    payload = []
    for f in files:
        b = await f.read()
        payload.append({"filename": f.filename, "content_b64": base64.b64encode(b).decode()})
    task = bulk_import_task.delay(payload, user["email"])
    return {"task_id": task.id}

@app.get("/tasks/{tid}")
def task_status(tid: str):
    
    try:
        r = AsyncResult(tid, app=cel)
        
        print(f"[Task Status] Task {tid}: state={r.state}")
        
        if r.state == "PROGRESS":
            info = r.info if r.info else {"current": 0, "total": 1, "status": "Processing..."}
            return {
                "state": r.state, 
                "info": info
            }
        elif r.state == "SUCCESS":
            result = r.result if r.result else {}
            print(f"[Task Status] Task {tid} SUCCESS: {result}")
            return {
                "state": r.state, 
                "result": result
            }
        elif r.state == "FAILURE":
            error_info = "Unknown error"
            if r.info:
                if isinstance(r.info, dict):
                    error_info = r.info.get("error", str(r.info))
                else:
                    error_info = str(r.info)
            
            print(f"[Task Status] Task {tid} FAILURE: {error_info}")
            return {
                "state": r.state, 
                "info": error_info
            }
        else:
            state_info = r.info if r.info else f"Task is {r.state.lower()}"
            return {
                "state": r.state,
                "info": state_info
            }
    except Exception as e:
        print(f"[Task Status] Error checking task {tid}: {e}")
        import traceback
        traceback.print_exc()
        return {
            "state": "ERROR",
            "info": f"Error checking task status: {str(e)}"
        }

class JDSearchRequest(BaseModel):
    jd_text: str
    top_k: int = 10

class TextSearchRequest(BaseModel):
    query: str
    location: str = ""

@app.post("/admin/upload_jd")
async def upload_jd(file: UploadFile = File(...), user=Depends(get_admin_user)):
    
    try:
        from extract_text import extract_text_from_bytes
        file_bytes = await file.read()
        jd_text = extract_text_from_bytes(file.filename, file_bytes)
        if not jd_text:
            raise HTTPException(status_code=400, detail="Could not extract text from file")
        
        parsed_jd = {}
        try:
            parsed_jd = parse_jd_text(jd_text)
        except Exception as parse_error:
            print(f"Warning: Could not parse JD (will return raw text): {parse_error}")
            parsed_jd = {"skills": [], "experience_years": None, "domain": "", "requirements": ""}
        
        return {
            "jd_text": jd_text,
            "parsed": parsed_jd
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error processing JD file: {str(e)}")

@app.post("/admin/search_by_jd")
async def search_by_jd(request: JDSearchRequest, user=Depends(get_admin_user)):
    
    try:
        cleanup_jd_cache()
        jd_hash = jd_text_hash(request.jd_text, request.location, request.top_k)
        cache_entry = get_cached_jd_results(jd_hash)
        cached = False
        enriched_results: List[Dict[str, Any]] = []
        parsed_jd = {}
        
        if cache_entry:
            logging.info(f"✅ JD cache HIT for hash {jd_hash[:8]}")
            enriched_results = cache_entry.get("results", [])
            parsed_jd = cache_entry.get("parsed_jd", {})
            cached = True
        else:
            logging.info(f"🔍 JD cache MISS for hash {jd_hash[:8]}")
            try:
                parsed_jd = parse_jd_text(request.jd_text)
            except Exception as parse_error:
                logging.warning(f"⚠️ Could not parse JD text: {parse_error}")
                parsed_jd = {"skills": [], "experience_years": None, "domain": "", "requirements": ""}
            
            top_k = max(1, min(request.top_k, 50))
            query_embedding, results = query_vector(request.jd_text, top_k=top_k)
            matched_ids = [result.get("id") for result in results if result.get("id")]
            
            if matched_ids:
                profiles_cursor_all = trainer_profiles.find(
                    {"profile_id": {"$in": matched_ids}},
                    {
                        "_id": 0,
                        "profile_id": 1,
                        "name": 1,
                        "email": 1,
                        "phone": 1,
                        "location": 1,
                        "skills": 1,
                        "skill_domains": 1,
                        "experience_years": 1,
                        "education": 1,
                        "certifications": 1,
                        "companies": 1,
                        "current_company": 1,
                        "clients": 1,
                        "raw_text": 1,
                    },
                )
                profiles_dict_all = {
                    profile["profile_id"]: profile
                    for profile in await profiles_cursor_all.to_list(length=len(matched_ids))
                }
                
                filtered_ids = set()
                if request.location and request.location.strip():
                    location_query = {
                        "profile_id": {"$in": matched_ids},
                        "location": {"$regex": request.location.strip(), "$options": "i"},
                    }
                    profiles_cursor_filtered = trainer_profiles.find(
                        location_query,
                        {"_id": 0, "profile_id": 1},
                    )
                    filtered_ids = {
                        profile["profile_id"]
                        for profile in await profiles_cursor_filtered.to_list(length=len(matched_ids))
                    }
                
                for result in results:
                    result_id = result.get("id")
                    score = result.get("score", 0)
                    
                    if request.location and request.location.strip():
                        if result_id not in filtered_ids:
                            continue
                    
                    if result_id and result_id in profiles_dict_all:
                        profile = profiles_dict_all[result_id]
                        enriched_results.append({
                            "name": profile.get("name", ""),
                            "email": profile.get("email", ""),
                            "profile_id": profile.get("profile_id", result_id),
                            "phone": profile.get("phone", ""),
                            "location": profile.get("location", ""),
                            "skills": profile.get("skills", []),
                            "skill_domains": profile.get("skill_domains", []),
                            "experience_years": profile.get("experience_years"),
                            "education": profile.get("education"),
                            "certifications": profile.get("certifications", []),
                            "companies": profile.get("companies", []),
                            "current_company": profile.get("current_company", ""),
                            "clients": profile.get("clients", []),
                            "score": score,
                            "match_percentage": score,
                            "raw_text": profile.get("raw_text", ""),
                        })
                    elif result_id:
                        metadata = result.get("metadata", {})
                        enriched_results.append({
                            "name": metadata.get("name", ""),
                            "email": metadata.get("email", ""),
                            "profile_id": metadata.get("profile_id", result_id),
                            "phone": "",
                            "location": metadata.get("location", ""),
                            "skills": metadata.get("skills", []),
                            "skill_domains": metadata.get("skill_domains", []),
                            "experience_years": metadata.get("experience_years"),
                            "education": metadata.get("education"),
                            "certifications": metadata.get("certifications", []),
                            "companies": metadata.get("companies", []),
                            "current_company": metadata.get("current_company", ""),
                            "clients": metadata.get("clients", []),
                            "score": score,
                            "match_percentage": score,
                            "raw_text": "",
                        })
            
            enriched_results.sort(key=lambda x: x.get("score", 0), reverse=True)
            store_cached_jd_results(jd_hash, request.jd_text, query_embedding, enriched_results, parsed_jd)
        
        return {
            "cached": cached,
            "parsed_jd": parsed_jd,
            "total_matches": len(enriched_results),
            "matches": enriched_results,
            "timestamp": datetime.utcnow().isoformat(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Search error: {str(e)}")

@app.post("/admin/search_by_text")
async def search_by_text(request: TextSearchRequest, user=Depends(get_admin_user)):
    
    try:
        query = request.query.strip()
        if not query:
            return {"total_matches": 0, "matches": []}
        
        _, results = query_vector(query, top_k=5)
        matched_ids = [result.get("id") for result in results if result.get("id")]
        
        enriched_results = []
        if matched_ids:
            profiles_cursor_all = trainer_profiles.find(
                {"profile_id": {"$in": matched_ids}},
                {"_id": 0, "profile_id": 1, "name": 1, "email": 1, "phone": 1, "location": 1, "skills": 1, "skill_domains": 1, "experience_years": 1, "education": 1, "certifications": 1, "companies": 1, "current_company": 1, "clients": 1, "raw_text": 1}
            )
            profiles_dict_all = {profile["profile_id"]: profile for profile in await profiles_cursor_all.to_list(length=len(matched_ids))}
            
            filtered_emails = set()
            if request.location and request.location.strip():
                location_query = {"profile_id": {"$in": matched_ids}, "location": {"$regex": request.location.strip(), "$options": "i"}}
                profiles_cursor_filtered = trainer_profiles.find(
                    location_query,
                    {"_id": 0, "profile_id": 1}
                )
                filtered_emails = {profile["profile_id"] for profile in await profiles_cursor_filtered.to_list(length=len(matched_ids))}
            
            for result in results:
                result_id = result.get("id")
                score = result.get("score", 0)
                
                if request.location and request.location.strip():
                    if result_id not in filtered_emails:
                        continue
                
                if result_id and result_id in profiles_dict_all:
                    profile = profiles_dict_all[result_id]
                    
                    match_percentage = min(100, max(0, int(score * 100)))
                    
                    enriched_results.append({
                        "name": profile.get("name", ""),
                        "email": profile.get("email", ""),
                        "profile_id": profile.get("profile_id", result_id),
                        "phone": profile.get("phone", ""),
                        "location": profile.get("location", ""),
                        "skills": profile.get("skills", []),
                        "skill_domains": profile.get("skill_domains", []),
                        "experience_years": profile.get("experience_years"),
                        "education": profile.get("education"),
                        "certifications": profile.get("certifications", []),
                        "companies": profile.get("companies", []),
                        "current_company": profile.get("current_company", ""),
                        "clients": profile.get("clients", []),
                        "score": round(score, 3),
                        "match_percentage": match_percentage,
                        "raw_text": profile.get("raw_text", "")
                    })
                elif result_id:
                    metadata = result.get("metadata", {})
                    match_percentage = min(100, max(0, int(score * 100)))
                    enriched_results.append({
                        "name": metadata.get("name", ""),
                        "email": metadata.get("email", ""),
                        "profile_id": metadata.get("profile_id", result_id),
                        "phone": "",
                        "location": "",
                        "skills": [],
                        "skill_domains": metadata.get("skill_domains", []),
                        "experience_years": None,
                        "education": None,
                        "certifications": [],
                        "companies": [],
                        "current_company": "",
                        "clients": [],
                        "score": round(score, 3),
                        "match_percentage": match_percentage,
                        "raw_text": ""
                    })
        
        enriched_results.sort(key=lambda x: x.get("score", 0), reverse=True)
        
        logging.warning(f"✅ Semantic search found {len(enriched_results)} matches for query: {query[:50]}...")
        print(f"📊 Returning {len(enriched_results)} matches for text search query: '{query[:50]}...'")
        if len(enriched_results) > 0:
            print(f"   First match: {enriched_results[0].get('name', 'N/A')} ({enriched_results[0].get('email', 'N/A')})")
        
        return {
            "total_matches": len(enriched_results),
            "matches": enriched_results
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Search error: {str(e)}")

@app.get("/admin/trainers_list")
async def get_all_trainers(user=Depends(get_admin_user)):
    
    try:
        try:
            await trainer_profiles.database.client.admin.command('ping')
        except Exception as conn_err:
            error_msg = str(conn_err)
            logging.error(f"❌ MongoDB connection test failed: {error_msg}")
            
            if "SSL" in error_msg or "TLS" in error_msg or "handshake" in error_msg:
                raise HTTPException(
                    status_code=503,
                    detail=f"MongoDB connection failed (SSL/TLS error). Please check: 1) IP whitelist in MongoDB Atlas, 2) Network connectivity, 3) Connection string format. Error: {error_msg}"
                )
            else:
                raise HTTPException(
                    status_code=503,
                    detail=f"MongoDB connection failed: {error_msg}"
                )
        
        pipeline = [
            {
                "$project": {
                    "name": 1,
                    "email": 1,
                    "skills": 1,
                    "experience_years": 1,
                    "skill_domains": {
                        "$ifNull": ["$skill_domains", []]
                    },
                    "updated_at": 1,
                    "uploaded_at": 1,
                    "sort_date": {
                        "$ifNull": [
                            {"$ifNull": ["$updated_at", "$uploaded_at"]},
                            datetime(1970, 1, 1)
                        ]
                    }
                }
            },
            {
                "$sort": {"sort_date": -1}
            }
        ]
        
        trainers = []
        async for trainer in trainer_profiles.aggregate(pipeline):
            trainers.append(trainer)
        
        logging.info(f"✅ Fetched {len(trainers)} trainers, sorted by most recent first")
        
        trainers_list = []
        for trainer in trainers:
            skill_domains = trainer.get("skill_domains", [])
            if (not skill_domains) and trainer.get("skills"):
                skill_domains = infer_skill_domains(trainer.get("skills", []))
            trainers_list.append({
                "name": trainer.get("name", ""),
                "email": trainer.get("email", ""),
                "experience_years": trainer.get("experience_years"),
                "skill_domains": skill_domains
            })
        
        logging.info(f"✅ Returning {len(trainers_list)} trainers (sorted by updated_at/uploaded_at descending)")
        
        return {
            "status": "success",
            "total": len(trainers_list),
            "trainers": trainers_list
        }
    except HTTPException:
        raise
    except Exception as e:
        error_msg = str(e)
        logging.error(f"❌ Error fetching trainers: {error_msg}")
        raise HTTPException(status_code=500, detail=f"Error fetching trainers: {error_msg}")

@app.delete("/admin/trainers/{trainer_email}")
async def delete_trainer_by_admin(trainer_email: str, user=Depends(get_admin_user)):
    
    try:
        result = await trainer_profiles.delete_one({"email": trainer_email})

        try:
            from vector_store import delete_vector
            delete_vector(trainer_email)
        except Exception as e:
            logging.warning(f"Vector mapping removal failed for {trainer_email}: {e}")

        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Trainer not found")

        return {
            "status": "success",
            "deleted": True,
            "message": f"Trainer {trainer_email} deleted successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error deleting trainer: {str(e)}")

@app.get("/trainer/profile")
async def get_trainer_profile(user=Depends(get_trainer_user)):
    
    profile = await trainer_profiles.find_one({"email": user["email"]})
    if profile:
        return {
            "name": profile.get("name"),
            "email": profile.get("email"),
            "skills": profile.get("skills", []),
            "experience_years": profile.get("experience_years"),
            "education": profile.get("education"),
            "certifications": profile.get("certifications", [])
        }
    else:
        return {
            "name": "",
            "email": user["email"],
            "skills": [],
            "experience_years": None,
            "education": None,
            "certifications": []
        }

@app.delete("/trainer/profile")
async def delete_trainer_profile(user=Depends(get_trainer_user)):
    
    try:
        email = user.get("email")
        if not email:
            raise HTTPException(status_code=400, detail="Missing user email")

        result = await trainer_profiles.delete_one({"email": email})

        try:
            from vector_store import delete_vector
            delete_vector(email)
        except Exception as e:
            logging.warning(f"Vector mapping removal failed for {email}: {e}")

        if result.deleted_count == 0:
            return {"status": "success", "deleted": False, "message": "No profile found to delete"}

        return {"status": "success", "deleted": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete profile: {str(e)}")

class TrainerUploadRequest(BaseModel):
    name: str
    email: str

@app.post("/trainer/upload_resume")
async def upload_resume(
    name: str = Form(...),
    email: str = Form(...),
    file: UploadFile = File(...),
    user=Depends(get_trainer_user)
):
    
    try:
        if email != user["email"]:
            raise HTTPException(status_code=403, detail="Email does not match logged-in trainer")
        
        from extract_text import extract_text_from_bytes
        from parse_service import parse_resume_text_sync
        from vector_store import upsert_vector
        
        file_bytes = await file.read()
        text = extract_text_from_bytes(file.filename, file_bytes)
        
        if not text or not text.strip():
            raise HTTPException(
                status_code=400, 
                detail="Could not extract text from resume file. Please ensure the file is a valid PDF, DOC, or image format. If using an image, make sure it's clear and readable."
            )
        
        parsed = parse_resume_text_sync(text)
        if not parsed.get("email"):
            fallback_email = extract_email_fallback(text)
            if fallback_email:
                logging.warning(f"📧 Trainer upload email extracted via fallback regex: {fallback_email}")
                parsed["email"] = fallback_email
        
        if not name or not name.strip():
            raise HTTPException(
                status_code=400,
                detail="Name is required. Please enter your name in the form."
            )
        
        if not email or not email.strip():
            raise HTTPException(
                status_code=400,
                detail="Email is required. Please enter your email in the form."
            )
        
        if len(text.strip()) < 50:
            logging.warning(f"⚠️ Uploaded resume for {email} contains very short text ({len(text.strip())} chars) but will be processed.")
        
        final_name = name.strip()
        final_email = email.strip()
        
        resume_file_bytes = file_bytes
        resume_filename = file.filename
        
        if file.filename and file.filename.lower().endswith(('.doc', '.docx')):
            from extract_text import convert_doc_to_pdf
            import tempfile
            from pathlib import Path
            
            suffix = '.doc' if file.filename.lower().endswith('.doc') else '.docx'
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
                temp_file.write(file_bytes)
                temp_doc_path = temp_file.name
            
            try:
                pdf_path = convert_doc_to_pdf(temp_doc_path)
                if pdf_path and os.path.exists(pdf_path):
                    with open(pdf_path, "rb") as pdf_f:
                        resume_file_bytes = pdf_f.read()
                    resume_filename = Path(file.filename).stem + ".pdf"
                    try:
                        os.remove(pdf_path)
                        pdf_dir = Path(pdf_path).parent
                        if pdf_dir.exists():
                            try:
                                os.rmdir(pdf_dir)
                            except:
                                pass
                    except:
                        pass
            except Exception as conv_err:
                print(f"⚠️ Conversion error, storing original file: {conv_err}")
            finally:
                try:
                    if os.path.exists(temp_doc_path):
                        os.unlink(temp_doc_path)
                except:
                    pass
        
        from bson import Binary
        
        profile_data = {
            "email": final_email,
            "name": final_name,
            "phone": parsed.get("phone", ""),
            "location": parsed.get("location", ""),
            "skills": parsed.get("skills", []),
            "skill_domains": infer_skill_domains(parsed.get("skills", []), text),
            "experience_years": parsed.get("experience_years"),
            "education": parsed.get("education"),
            "certifications": parsed.get("certifications", []),
            "companies": parsed.get("companies", []),
            "current_company": parsed.get("current_company", ""),
            "clients": parsed.get("clients", []),
            "raw_text": text,
            "resume_file": Binary(resume_file_bytes),
            "resume_filename": resume_filename,
            "updated_at": datetime.utcnow()
        }
        
        existing_profile = await trainer_profiles.find_one({"email": email})
        
        if existing_profile:
            profile_data["uploaded_at"] = existing_profile.get("uploaded_at", datetime.utcnow())
            await trainer_profiles.update_one(
                {"email": email},
                {"$set": profile_data}
            )
            print(f"🔄 Updated existing profile for email: {email}")
        else:
            profile_data["uploaded_at"] = datetime.utcnow()
            profile_data["created_at"] = datetime.utcnow()
            await trainer_profiles.insert_one(profile_data)
            print(f"➕ Created new profile for email: {email}")
        
        upsert_vector(
            email,
            text,
            {
                "email": email, 
                "name": profile_data["name"],
                "skills": profile_data.get("skills", []),
                "skill_domains": profile_data.get("skill_domains", [])
            }
        )
        
        return {
            "status": "success",
            "message": "Resume uploaded and processed successfully",
            "profile": {
                "name": profile_data["name"],
                "email": profile_data["email"],
                "skills": profile_data["skills"],
                "experience_years": profile_data["experience_years"],
                "education": profile_data["education"],
                "certifications": profile_data["certifications"]
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error processing resume: {str(e)}")

@app.get("/admin/trainer/{trainer_email}/download_pdf")
async def download_trainer_pdf(trainer_email: str, user=Depends(get_admin_user)):
    """Download the original resume file (PDF or converted PDF from DOC/DOCX)"""
    try:
        profile = await trainer_profiles.find_one({"email": trainer_email})
        if not profile:
            raise HTTPException(status_code=404, detail="Trainer not found")
        
        resume_file = profile.get("resume_file")
        if not resume_file:
            raise HTTPException(status_code=404, detail="Resume file not found in database")
        
        trainer_name = profile.get("name", "resume")
        resume_filename = f"{trainer_name.replace(' ', '_')}.pdf"
        
        from fastapi.responses import Response
        from bson import Binary
        
        if isinstance(resume_file, Binary):
            file_bytes = bytes(resume_file)
        elif isinstance(resume_file, bytes):
            file_bytes = resume_file
        else:
            file_bytes = bytes(resume_file)
        
        return Response(
            content=file_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{resume_filename}"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error downloading resume: {str(e)}")

@app.post("/admin/export_trainers_to_excel")
async def export_trainers_to_excel(request: dict, user=Depends(get_admin_user)):
    """Export selected trainers to Excel file"""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, Alignment
        from io import BytesIO
        
        trainer_emails = request.get("trainer_emails", [])
        if not trainer_emails:
            raise HTTPException(status_code=400, detail="No trainers selected")
        
        profiles = []
        async for profile in trainer_profiles.find({"email": {"$in": trainer_emails}}):
            profiles.append(profile)
        
        wb = Workbook()
        ws = wb.active
        ws.title = "Trainers"
        
        headers = ["Name", "Email", "Phone", "Experience (Years)", "Skills", "Education", "Certifications", "Current Company", "Companies Worked", "Clients"]
        ws.append(headers)
        
        header_font = Font(bold=True)
        for cell in ws[1]:
            cell.font = header_font
            cell.alignment = Alignment(horizontal='center')
        
        for profile in profiles:
            name = profile.get("name", "N/A")
            email = profile.get("email", "N/A")
            phone = profile.get("phone", "")
            experience = profile.get("experience_years", "")
            skills = ", ".join(profile.get("skills", [])) if profile.get("skills") else ""
            education = ""
            if profile.get("education"):
                edu = profile.get("education")
                if isinstance(edu, str):
                    education = edu
                elif isinstance(edu, list):
                    edu_parts = []
                    for e in edu:
                        if isinstance(e, str):
                            edu_parts.append(e)
                        elif isinstance(e, dict):
                            edu_text = f"{e.get('degree', '')} from {e.get('institution', '')}"
                            if e.get('year'):
                                edu_text += f" ({e.get('year')})"
                            edu_parts.append(edu_text)
                    education = "; ".join(edu_parts)
            certifications = ", ".join(profile.get("certifications", [])) if profile.get("certifications") else ""
            current_company = profile.get("current_company", "")
            companies = ", ".join(profile.get("companies", [])) if profile.get("companies") else ""
            clients = ", ".join(profile.get("clients", [])) if profile.get("clients") else ""
            
            ws.append([name, email, phone, experience, skills, education, certifications, current_company, companies, clients])
        
        for column in ws.columns:
            max_length = 0
            column_letter = column[0].column_letter
            for cell in column:
                try:
                    if len(str(cell.value)) > max_length:
                        max_length = len(str(cell.value))
                except:
                    pass
            adjusted_width = min(max_length + 2, 50)
            ws.column_dimensions[column_letter].width = adjusted_width
        
        buffer = BytesIO()
        wb.save(buffer)
        buffer.seek(0)
        
        from fastapi.responses import Response
        return Response(
            content=buffer.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="trainers_export.xlsx"'}
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating Excel: {str(e)}")
