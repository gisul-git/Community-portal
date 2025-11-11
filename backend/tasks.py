from celery_app import cel
from extract_text import extract_text_from_bytes, convert_doc_to_pdf
from parse_service import parse_resume_text_sync
from vector_store import upsert_vector
from db_sync import get_db_client, db_name
from skill_domains import infer_skill_domains
import base64, os, tempfile, logging, re
from datetime import datetime
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from bson import Binary
from uuid import uuid4
from typing import Dict, Any, List, Optional, Tuple

logger = logging.getLogger(__name__)

@cel.task(name="tasks.convert_doc_to_pdf_task")
def convert_doc_to_pdf_task(file_data):
    
    try:
        filename = file_data.get("filename", "unknown")
        content_b64 = file_data.get("content_b64")
        
        if not content_b64:
            logger.warning(f"❌ No content provided for {filename}")
            return None
        
        logger.warning(f"🧾 Converting {filename} to PDF...")
        
        file_bytes = base64.b64decode(content_b64)
        
        suffix = '.doc' if filename.lower().endswith('.doc') else '.docx'
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_file.write(file_bytes)
            temp_doc_path = temp_file.name
        
        try:
            pdf_path = convert_doc_to_pdf(temp_doc_path)
            
            if not pdf_path or not os.path.exists(pdf_path):
                logger.warning(f"❌ Conversion failed for {filename}")
                return None
            
            with open(pdf_path, "rb") as pdf_f:
                pdf_bytes = pdf_f.read()
            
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
            
            pdf_b64 = base64.b64encode(pdf_bytes).decode('utf-8')
            pdf_filename = Path(filename).stem + ".pdf"
            
            logger.warning(f"✅ Converted {filename} → {pdf_filename} ({len(pdf_bytes)} bytes)")
            return {
                "filename": pdf_filename,
                "content_b64": pdf_b64,
                "original_filename": filename
            }
            
        finally:
            try:
                if os.path.exists(temp_doc_path):
                    os.unlink(temp_doc_path)
            except:
                pass
                
    except Exception as e:
        logger.warning(f"❌ Conversion error for {file_data.get('filename', 'unknown')}: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return None

def convert_doc_to_pdf_local(file_data):
    
    filename = file_data.get("filename", "unknown")
    content_b64 = file_data.get("content_b64")
    
    if not content_b64:
        raise ValueError(f"No content provided for {filename}")
    
    logger.warning(f"🧾 (local) Converting {filename} to PDF...")
    
    file_bytes = base64.b64decode(content_b64)
    
    suffix = '.doc' if filename.lower().endswith('.doc') else '.docx'
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
        temp_file.write(file_bytes)
        temp_doc_path = temp_file.name
    
    pdf_path = None
    try:
        pdf_path = convert_doc_to_pdf(temp_doc_path)
        
        if not pdf_path or not os.path.exists(pdf_path):
            raise RuntimeError(f"Conversion failed for {filename}")
        
        with open(pdf_path, "rb") as pdf_f:
            pdf_bytes = pdf_f.read()
        
        pdf_b64 = base64.b64encode(pdf_bytes).decode('utf-8')
        pdf_filename = Path(filename).stem + ".pdf"
        
        logger.warning(f"✅ (local) Converted {filename} → {pdf_filename} ({len(pdf_bytes)} bytes)")
        return {
            "filename": pdf_filename,
            "content_b64": pdf_b64,
            "original_filename": filename
        }
    finally:
        try:
            if pdf_path and os.path.exists(pdf_path):
                os.remove(pdf_path)
                pdf_dir = Path(pdf_path).parent
                if pdf_dir.exists():
                    try:
                        os.rmdir(pdf_dir)
                    except:
                        pass
        except:
            pass
        try:
            if os.path.exists(temp_doc_path):
                os.unlink(temp_doc_path)
        except:
            pass

EMAIL_REGEX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

def extract_email_fallback(text: str) -> str | None:
    if not text:
        return None
    match = EMAIL_REGEX.search(text)
    if match:
        return match.group(0).strip().lower()
    return None

def clean_text_content(text: str) -> str:
    if not text:
        return ""
    text = text.replace("\r", " ")
    text = re.sub(r"[^\x09\x0A\x0D\x20-\x7E]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()

def default_parsed_profile() -> Dict[str, Any]:
    return {
        "name": None,
        "email": None,
        "phone": None,
        "location": None,
        "skills": [],
        "experience_years": None,
        "education": [],
        "certifications": [],
        "companies": [],
        "current_company": None,
        "clients": []
    }

def normalize_list_field(value: Any) -> List[str]:
    if value is None:
        return []
    normalized: List[str] = []
    if isinstance(value, list):
        for item in value:
            if isinstance(item, (str, int, float)):
                text = str(item).strip()
                if text:
                    normalized.append(text)
            elif isinstance(item, dict):
                text = " ".join(str(v).strip() for v in item.values() if v)
                text = text.strip()
                if text:
                    normalized.append(text)
    elif isinstance(value, (str, int, float)):
        text = str(value).strip()
        if text:
            normalized.append(text)
    return normalized

def sanitize_scalar(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return str(value)
    text = str(value).strip()
    return text or None

def extract_text_from_file(filename: str, file_bytes: bytes) -> str:
    text = extract_text_from_bytes(filename, file_bytes)
    return clean_text_content(text)

def parse_resume_data(filename: str, text: str) -> Dict[str, Any]:
    parsed_raw = {}
    try:
        parsed_raw = parse_resume_text_sync(text) or {}
    except Exception as e:
        logger.exception(f"❌ OpenAI parsing failed for {filename}: {e}")
        raise
    
    if not isinstance(parsed_raw, dict):
        parsed_raw = {}
    
    profile = default_parsed_profile()
    profile["name"] = sanitize_scalar(parsed_raw.get("name"))
    
    email_value = sanitize_scalar(parsed_raw.get("email"))
    profile["email"] = email_value.lower() if email_value else None
    
    profile["phone"] = sanitize_scalar(parsed_raw.get("phone"))
    profile["location"] = sanitize_scalar(parsed_raw.get("location"))
    profile["skills"] = normalize_list_field(parsed_raw.get("skills"))
    
    experience_raw = parsed_raw.get("experience_years")
    if isinstance(experience_raw, (int, float)):
        profile["experience_years"] = experience_raw
    elif isinstance(experience_raw, str):
        experience_raw = experience_raw.strip()
        try:
            profile["experience_years"] = float(experience_raw)
        except ValueError:
            profile["experience_years"] = None
    else:
        profile["experience_years"] = None
    
    education_value = parsed_raw.get("education")
    profile["education"] = normalize_list_field(education_value)
    
    profile["certifications"] = normalize_list_field(parsed_raw.get("certifications"))
    profile["companies"] = normalize_list_field(parsed_raw.get("companies"))
    profile["clients"] = normalize_list_field(parsed_raw.get("clients"))
    profile["current_company"] = sanitize_scalar(parsed_raw.get("current_company"))
    
    return profile

def identify_missing_fields(profile: Dict[str, Any]) -> List[str]:
    missing = []
    if not profile.get("email"):
        missing.append("email")
    if not profile.get("phone"):
        missing.append("phone")
    if not profile.get("location"):
        missing.append("location")
    if not profile.get("skills"):
        missing.append("skills")
    if profile.get("experience_years") is None:
        missing.append("experience_years")
    if not profile.get("education"):
        missing.append("education")
    if not profile.get("certifications"):
        missing.append("certifications")
    if not profile.get("companies"):
        missing.append("companies")
    if not profile.get("current_company"):
        missing.append("current_company")
    if not profile.get("clients"):
        missing.append("clients")
    return missing

def prepare_resume_bytes(file_data: Dict[str, Any], filename: str, original_bytes: bytes) -> Tuple[bytes, str, List[str]]:
    issues: List[str] = []
    stored_bytes = original_bytes
    stored_filename = filename
    
    if filename.lower().endswith((".doc", ".docx")):
        try:
            converted = convert_doc_to_pdf_local(file_data)
            stored_bytes = base64.b64decode(converted["content_b64"])
            stored_filename = converted["filename"]
        except Exception as conv_err:
            logger.exception(f"⚠️ DOC/DOCX conversion failed for {filename}: {conv_err}")
            issues.append(f"DOC conversion failed: {conv_err}")
            stored_bytes = original_bytes
            stored_filename = filename
    return stored_bytes, stored_filename, issues

def build_profile_document(
    parsed_profile: Dict[str, Any],
    text: str,
    original_filename: str,
    stored_filename: str,
    stored_bytes: bytes,
    uploaded_by_admin: str,
    missing_fields: List[str],
    issues: List[str],
    skill_domains: List[str]
) -> Dict[str, Any]:
    profile_id = str(uuid4())
    now = datetime.utcnow()
    status = "partial" if missing_fields or issues else "complete"
    
    profile_doc: Dict[str, Any] = {
        "_id": profile_id,
        "profile_id": profile_id,
        "name": parsed_profile.get("name"),
        "email": parsed_profile.get("email"),
        "phone": parsed_profile.get("phone"),
        "location": parsed_profile.get("location"),
        "skills": parsed_profile.get("skills", []),
        "skill_domains": skill_domains,
        "experience_years": parsed_profile.get("experience_years"),
        "education": parsed_profile.get("education", []),
        "certifications": parsed_profile.get("certifications", []),
        "companies": parsed_profile.get("companies", []),
        "current_company": parsed_profile.get("current_company"),
        "clients": parsed_profile.get("clients", []),
        "missing_fields": missing_fields,
        "issues": issues,
        "status": status,
        "raw_text": text,
        "resume_file": Binary(stored_bytes),
        "resume_filename": stored_filename,
        "source_filename": original_filename,
        "uploaded_by": uploaded_by_admin,
        "uploaded_at": now,
        "updated_at": now,
        "file_size_bytes": len(stored_bytes),
    }
    return profile_doc

def store_profile_document(profile_doc: Dict[str, Any]) -> bool:
    client = None
    try:
        client = get_db_client()
        db = client[db_name]
        trainer_profiles = db["trainer_profiles"]
        trainer_profiles.insert_one(profile_doc)
        return True
    except Exception as db_err:
        logger.exception(f"❌ Database insert failed for {profile_doc.get('source_filename')}: {db_err}")
        return False
    finally:
        if client:
            try:
                client.close()
            except Exception:
                pass

def embed_profile_text(profile_doc: Dict[str, Any], text: str) -> None:
    upsert_vector(
        profile_doc["profile_id"],
        text,
        {
            "profile_id": profile_doc["profile_id"],
            "email": profile_doc.get("email"),
            "name": profile_doc.get("name"),
            "skills": profile_doc.get("skills", []),
            "skill_domains": profile_doc.get("skill_domains", []),
            "education": profile_doc.get("education", []),
            "certifications": profile_doc.get("certifications", []),
            "companies": profile_doc.get("companies", []),
            "clients": profile_doc.get("clients", []),
            "experience_years": profile_doc.get("experience_years"),
            "location": profile_doc.get("location"),
            "current_company": profile_doc.get("current_company"),
        }
    )

def process_resume_entry(file_data: Dict[str, Any], uploaded_by_admin: str) -> Dict[str, Any]:
    filename = file_data.get("filename", "unknown")
    result: Dict[str, Any] = {"filename": filename}
    issues: List[str] = []
    
    try:
        content_b64 = file_data.get("content_b64")
        if not content_b64:
            raise ValueError("Missing content_b64 payload")
        original_bytes = base64.b64decode(content_b64)
    except Exception as decode_err:
        logger.exception(f"❌ Base64 decode failed for {filename}: {decode_err}")
        return {
            "filename": filename,
            "status": "failed",
            "error": f"Base64 decode failed: {decode_err}",
            "missing_fields": []
        }
    
    stored_bytes, stored_filename, conversion_issues = prepare_resume_bytes(file_data, filename, original_bytes)
    issues.extend(conversion_issues)
    
    text = ""
    try:
        text = extract_text_from_file(filename, original_bytes)
        if not text and stored_filename != filename:
            text = extract_text_from_file(stored_filename, stored_bytes)
    except Exception as extraction_err:
        logger.exception(f"❌ Text extraction failed for {filename}: {extraction_err}")
        return {
            "filename": filename,
            "status": "failed",
            "error": f"Text extraction failed: {extraction_err}",
            "missing_fields": []
        }
    
    if not text:
        logger.warning(f"⚠️ No text could be extracted from {filename}")
        return {
            "filename": filename,
            "status": "failed",
            "error": "No text extracted from file",
            "missing_fields": []
        }
    
    try:
        parsed_profile = parse_resume_data(filename, text)
    except Exception as parse_err:
        issues.append(f"OpenAI parsing failed: {parse_err}")
        parsed_profile = default_parsed_profile()
    
    if not parsed_profile.get("email"):
        fallback_email = extract_email_fallback(text)
        if fallback_email:
            parsed_profile["email"] = fallback_email
            issues.append("Email inferred via fallback regex")
    
    missing_fields = identify_missing_fields(parsed_profile)
    skill_domains = infer_skill_domains(parsed_profile.get("skills", []), text)
    
    profile_doc = build_profile_document(
        parsed_profile,
        text,
        filename,
        stored_filename,
        stored_bytes,
        uploaded_by_admin,
        missing_fields,
        issues.copy(),
        skill_domains
    )
    
    stored_successfully = store_profile_document(profile_doc)
    if not stored_successfully:
        return {
            "filename": filename,
            "status": "failed",
            "error": "Database insert failed",
            "missing_fields": missing_fields
        }
    
    try:
        embed_profile_text(profile_doc, text)
    except Exception as embed_err:
        logger.exception(f"⚠️ Embedding failed for {filename}: {embed_err}")
        issues.append(f"Embedding failed: {embed_err}")
    
    status = "partial" if missing_fields or issues else "ok"
    result.update({
        "status": status,
        "profile_id": profile_doc["profile_id"],
        "missing_fields": missing_fields,
    })
    if issues:
        result["issues"] = issues
    return result

@cel.task(bind=True, name="tasks.bulk_import_task")
def bulk_import_task(self, files_payload, uploaded_by_admin):
    files_payload = files_payload or []
    total = len(files_payload)
    
    logger.warning("\n" + "=" * 80)
    logger.warning("🚀 STARTING BULK IMPORT TASK (resilient pipeline)")
    logger.warning("=" * 80)
    logger.warning(f"Total files: {total}")
    logger.warning(f"Uploaded by: {uploaded_by_admin}")
    logger.warning("=" * 80 + "\n")
    
    if total == 0:
        summary = {
            "imported": 0,
            "failed": 0,
            "failed_files": [],
            "partial_imports": 0,
            "timestamp": datetime.utcnow().isoformat(),
            "failed_details": []
        }
        return summary
    
    results: List[Dict[str, Any]] = []
    try:
        self.update_state(state="PROGRESS", meta={"current": 0, "total": total, "status": "Starting bulk processing"})
    except Exception:
        pass
    
    with ThreadPoolExecutor(max_workers=4) as executor:
        future_to_filename = {
            executor.submit(process_resume_entry, file_data, uploaded_by_admin): file_data.get("filename", f"file_{idx}")
            for idx, file_data in enumerate(files_payload, start=1)
        }
        
        for index, future in enumerate(as_completed(future_to_filename), start=1):
            filename = future_to_filename[future]
            try:
                result = future.result()
            except Exception as unexpected_err:
                logger.exception(f"❌ Unexpected error while processing {filename}: {unexpected_err}")
                result = {
                    "filename": filename,
                    "status": "failed",
                    "error": str(unexpected_err),
                    "missing_fields": []
                }
            results.append(result)
            
            status = result.get("status", "failed")
            if status == "ok":
                logger.warning(f"✅ Processed file {index}/{total}: {filename}")
            elif status == "partial":
                logger.warning(f"✅ Processed file {index}/{total}: {filename} (partial)")
                missing = result.get("missing_fields", [])
                if missing:
                    logger.warning(f"⚠️ Missing fields for {filename}: {', '.join(missing)}")
                for note in result.get("issues", []):
                    logger.warning(f"⚠️ {filename}: {note}")
            else:
                logger.warning(f"❌ Failed file {index}/{total}: {filename} - {result.get('error', 'Unknown error')}")
            
            try:
                self.update_state(
                    state="PROGRESS",
                    meta={
                        "current": index,
                        "total": total,
                        "status": f"Processed {index}/{total} files"
                    }
                )
            except Exception:
                pass
    
    imported_count = sum(1 for r in results if r.get("status") in {"ok", "partial"})
    failed_records = [r for r in results if r.get("status") == "failed"]
    failed_files = [r.get("filename", "unknown") for r in failed_records]
    failed_details = [
        {"filename": r.get("filename", "unknown"), "error": r.get("error", "Unknown error")}
        for r in failed_records
    ]
    partial_imports = sum(1 for r in results if r.get("status") == "partial")
    
    logger.warning("=" * 80)
    logger.warning(f"✅ Bulk import complete — Imported (including partial): {imported_count}/{total}")
    logger.warning(f"⚠️ Partial imports: {partial_imports}")
    if failed_files:
        logger.warning(f"⚠️ Failed files ({len(failed_files)}):")
        for item in failed_details:
            logger.warning(f"   ❌ {item['filename']}: {item['error']}")
    else:
        logger.warning("🎉 No failed files")
    logger.warning("=" * 80)
    
    summary = {
        "imported": imported_count,
        "failed": len(failed_files),
        "failed_files": failed_files,
        "partial_imports": partial_imports,
        "timestamp": datetime.utcnow().isoformat(),
        "failed_details": failed_details
    }
    
    try:
        self.update_state(state="SUCCESS", meta=summary)
    except Exception:
        pass
    
    return summary
