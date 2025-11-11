import logging
import os
import pickle
import hashlib
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import faiss
import numpy as np
from dotenv import load_dotenv
from openai import OpenAI

from db_sync import get_db_client, db_name

load_dotenv()

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

DATA_DIR = Path(__file__).parent / "data"
FAISS_INDEX_PATH = DATA_DIR / "faiss_index.bin"
VECTOR_STORE_PATH = DATA_DIR / "vector_store.pkl"

DATA_DIR.mkdir(exist_ok=True)

EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_DIMENSION = 1536
MAX_CACHE_ENTRIES = 500
CACHE_TTL_DAYS = 7

print("🧠 FAISS mode active (local vector search).")
logging.warning(f"✅ Using OpenAI {EMBEDDING_MODEL} ({EMBEDDING_DIMENSION} dimensions)")

faiss_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
vector_store: Dict[int, Dict[str, Any]] = {}

if FAISS_INDEX_PATH.exists() and VECTOR_STORE_PATH.exists():
    try:
        faiss_index = faiss.read_index(str(FAISS_INDEX_PATH))
        if faiss_index.d != EMBEDDING_DIMENSION:
            raise ValueError(
                f"FAISS index dimension mismatch: expected {EMBEDDING_DIMENSION}, got {faiss_index.d}. "
                "Rebuild the FAISS index with the current embedding model."
            )
        with open(VECTOR_STORE_PATH, "rb") as f:
            vector_store = pickle.load(f)
        print(f"✅ Loaded FAISS index with {faiss_index.ntotal} vectors (dimension: {faiss_index.d})")
    except Exception as e:
        print(f"⚠️ Error loading FAISS assets: {e}. Starting fresh index.")
        faiss_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
        vector_store = {}
else:
    print("📝 Starting with new FAISS index")


# ---------------------------------------------------------------------------
# Utility helpers
# ---------------------------------------------------------------------------

def save_faiss_index() -> None:
    try:
        faiss.write_index(faiss_index, str(FAISS_INDEX_PATH))
        with open(VECTOR_STORE_PATH, "wb") as f:
            pickle.dump(vector_store, f)
        logging.info("💾 Persisted FAISS index to disk")
    except Exception as e:
        logging.warning(f"⚠️ Failed to save FAISS index: {e}")


def normalize_vector(vec: np.ndarray) -> np.ndarray:
    vec = np.asarray(vec, dtype=np.float32)
    norm = np.linalg.norm(vec)
    if norm == 0:
        return vec
    return vec / norm


def expand_text_context(text: str) -> str:
    prompt = f"""
    Expand the following job or resume text by adding semantically related keywords,
    concise domain-relevant phrases, and important synonyms. Keep the result under 200 words.

    Input:
    {text}

    Expanded:
    """
    try:
        response = client.responses.create(model="gpt-4o-mini", input=prompt)
        expanded = (
            response.output[0].content[0].text.strip()
            if response and response.output
            else ""
        )
        expanded = expanded or text
        logging.warning(f"🧠 Expanded Context: {expanded[:200]}...")
        return expanded
    except Exception as e:
        logging.warning(f"⚠️ Context expansion failed: {e}")
        return text


def build_resume_composite_text(raw_text: str, metadata: Dict[str, Any]) -> str:
    parts: List[str] = []
    skills = metadata.get("skills") or []
    education = metadata.get("education") or []
    certifications = metadata.get("certifications") or []
    companies = metadata.get("companies") or []
    clients = metadata.get("clients") or []
    location = metadata.get("location") or ""
    current_company = metadata.get("current_company") or ""
    experience_years = metadata.get("experience_years")

    if skills:
        parts.append("Skills: " + ", ".join(skills))
    if companies:
        parts.append("Companies: " + ", ".join(companies))
    if clients:
        parts.append("Clients: " + ", ".join(clients))
    if education:
        parts.append("Education: " + ", ".join(education))
    if certifications:
        parts.append("Certifications: " + ", ".join(certifications))
    if current_company:
        parts.append(f"Current company: {current_company}")
    if location:
        parts.append(f"Location: {location}")
    if experience_years is not None:
        parts.append(f"Experience years: {experience_years}")

    parts.append(raw_text or "")
    composite = " ".join(parts)
    return composite.strip()


def generate_embedding(text: str) -> np.ndarray:
    expanded = expand_text_context(text)
    response = client.embeddings.create(model=EMBEDDING_MODEL, input=[expanded])
    embedding = response.data[0].embedding
    return normalize_vector(np.array(embedding, dtype=np.float32))


def rescale_score(distance: float) -> float:
    """
    Convert a distance (0 = perfect cosine match) into a readable 0–100 score.
    """
    if distance is None:
        return 0.0
    if distance < 0:
        distance = 0
    if distance <= 1:
        score = (1 - distance) * 100
    else:
        score = max(0, 100 - distance * 50)
    return round(min(score, 100), 2)


def jd_text_hash(text: str, location: str = "", top_k: int = 10) -> str:
    normalized_text = " ".join((text or "").lower().split())
    normalized_location = " ".join((location or "").lower().split())
    payload = f"{normalized_text}||loc:{normalized_location}||k:{top_k}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def cleanup_jd_cache(max_entries: int = MAX_CACHE_ENTRIES, ttl_days: int = CACHE_TTL_DAYS) -> None:
    client_conn = None
    try:
        client_conn = get_db_client()
        db = client_conn[db_name]
        collection = db["jd_search_cache"]

        expiry = datetime.utcnow() - timedelta(days=ttl_days)
        collection.delete_many({"timestamp": {"$lt": expiry}})

        count = collection.count_documents({})
        if count > max_entries:
            overflow = count - max_entries
            ids = (
                collection.find({}, {"_id": 1})
                .sort("timestamp", 1)
                .limit(overflow)
            )
            collection.delete_many({"_id": {"$in": [doc["_id"] for doc in ids]}})
    except Exception as e:
        logging.warning(f"⚠️ JD cache cleanup failed: {e}")
    finally:
        if client_conn:
            try:
                client_conn.close()
            except Exception:
                pass


def get_cached_jd_results(jd_hash: str, ttl_days: int = CACHE_TTL_DAYS) -> Optional[Dict[str, Any]]:
    client_conn = None
    try:
        client_conn = get_db_client()
        db = client_conn[db_name]
        collection = db["jd_search_cache"]
        entry = collection.find_one({"jd_hash": jd_hash})
        if not entry:
            return None
        timestamp = entry.get("timestamp")
        if timestamp and timestamp < datetime.utcnow() - timedelta(days=ttl_days):
            collection.delete_one({"_id": entry["_id"]})
            return None
        embedding = entry.get("embedding")
        return {
            "results": entry.get("results", []),
            "embedding": np.array(embedding, dtype=np.float32) if embedding else None,
            "parsed_jd": entry.get("parsed_jd"),
            "timestamp": timestamp,
        }
    except Exception as e:
        logging.warning(f"⚠️ Failed retrieving JD cache: {e}")
        return None
    finally:
        if client_conn:
            try:
                client_conn.close()
            except Exception:
                pass


def store_cached_jd_results(
    jd_hash: str,
    jd_text: str,
    embedding: Optional[np.ndarray],
    results: List[Dict[str, Any]],
    parsed_jd: Optional[Dict[str, Any]] = None,
) -> None:
    client_conn = None
    try:
        client_conn = get_db_client()
        db = client_conn[db_name]
        collection = db["jd_search_cache"]
        payload = {
            "jd_hash": jd_hash,
            "jd_text": jd_text,
            "embedding": embedding.tolist() if embedding is not None else None,
            "results": results,
            "parsed_jd": parsed_jd,
            "timestamp": datetime.utcnow(),
        }
        collection.replace_one({"jd_hash": jd_hash}, payload, upsert=True)
    except Exception as e:
        logging.warning(f"⚠️ Failed storing JD cache: {e}")
    finally:
        if client_conn:
            try:
                client_conn.close()
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Vector management
# ---------------------------------------------------------------------------

def upsert_vector(vector_id: str, raw_text: str, metadata: Dict[str, Any]) -> None:
    composite_text = build_resume_composite_text(raw_text, metadata)
    embedding = generate_embedding(composite_text)

    existing_idx = None
    for idx, stored in vector_store.items():
        if stored.get("id") == vector_id:
            existing_idx = idx
            break

    if existing_idx is not None:
        del vector_store[existing_idx]

    faiss_index.add(embedding.reshape(1, -1))
    current_idx = faiss_index.ntotal - 1
    vector_store[current_idx] = {"id": vector_id, "metadata": metadata}
    logging.info(f"➕ Indexed vector for ID: {vector_id} (index={current_idx})")
    save_faiss_index()


def perform_faiss_search(embedding: np.ndarray, top_k: int = 10) -> List[Dict[str, Any]]:
    if faiss_index.ntotal == 0:
        logging.warning("⚠️ FAISS index empty.")
        return []

    embedding = embedding.reshape(1, -1)
    distances, indices = faiss_index.search(embedding, top_k)

    results: List[Dict[str, Any]] = []
    seen_ids = set()

    for position, (idx, raw_score) in enumerate(zip(indices[0], distances[0])):
        if idx < 0 or idx not in vector_store:
            continue

        entry = vector_store[idx]
        vector_id = entry["id"]

        if vector_id in seen_ids:
            continue
        seen_ids.add(vector_id)

        similarity = float(raw_score)
        similarity = max(-1.0, min(1.0, similarity))
        distance = max(0.0, 1 - similarity)
        score = rescale_score(distance)

        results.append(
            {
                "id": vector_id,
                "score": score,
                "similarity": round(similarity, 4),
                "metadata": entry.get("metadata", {}),
                "rank": position + 1,
            }
        )

    logging.warning(f"🔍 FAISS search returned {len(results)} results")
    return results


def query_vector(text: str, top_k: int = 10) -> Tuple[np.ndarray, List[Dict[str, Any]]]:
    embedding = generate_embedding(text)
    results = perform_faiss_search(embedding, top_k=top_k)
    return embedding, results


def delete_vector(vector_id: str) -> bool:
    to_remove = [idx for idx, stored in vector_store.items() if stored.get("id") == vector_id]
    if not to_remove:
        return False
    for idx in to_remove:
        vector_store.pop(idx, None)
    save_faiss_index()
    logging.info(f"🗑️ Removed vector mappings for ID: {vector_id}")
    return True


def clear_all_vectors() -> bool:
    global faiss_index, vector_store
    faiss_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
    vector_store = {}
    save_faiss_index()
    logging.info("🗑️ Cleared FAISS index and vector metadata")
    return True


def generate_explanation(jd_text: str, resume_text: str) -> str:
    prompt = f"""
    Job Description:
    {jd_text}

    Resume Text:
    {resume_text}

    Explain in 2 sentences why this resume is a good semantic match for the job description.
    """
    try:
        response = client.responses.create(model="gpt-4o-mini", input=prompt)
        explanation = (
            response.output[0].content[0].text.strip()
            if response and response.output
            else ""
        )
        explanation = explanation or "Explanation not available."
        logging.warning(f"💬 Match Explanation: {explanation[:200]}...")
        return explanation
    except Exception as e:
        logging.warning(f"⚠️ Explanation generation failed: {e}")
        return "Explanation not available."


