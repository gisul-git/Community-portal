import logging
import os
import pickle
import hashlib
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Set

import faiss
import numpy as np
from dotenv import load_dotenv
from openai import OpenAI

from db_sync import get_db_client, db_name

load_dotenv()

openai_api_key = os.getenv("OPENAI_API_KEY")
if not openai_api_key or openai_api_key.startswith("sk-xxxxx") or len(openai_api_key) < 20:
    print("⚠️  WARNING: OPENAI_API_KEY is not set or appears to be a placeholder!")
    print("   Please set OPENAI_API_KEY in your .env file or environment variables.")
    print("   Get your API key from: https://platform.openai.com/account/api-keys")
    print("   Example .env file location: backend/.env or project root .env")

client = OpenAI(api_key=openai_api_key)

DATA_DIR = Path(__file__).parent.parent / "data"
FAISS_INDEX_PATH = DATA_DIR / "faiss_index.bin"
VECTOR_STORE_PATH = DATA_DIR / "vector_store.pkl"

DATA_DIR.mkdir(exist_ok=True)

EMBEDDING_MODEL = "text-embedding-3-small"
EMBEDDING_DIMENSION = 1536
MAX_CACHE_ENTRIES = 500
CACHE_TTL_DAYS = 7

print("🧠 FAISS mode active (local vector search).")
logging.warning(f"✅ Using OpenAI {EMBEDDING_MODEL} ({EMBEDDING_DIMENSION} dimensions)")

# Strategy 5: Use IndexHNSW for faster approximate search (10-100x faster for large datasets)
# Falls back to IndexFlatIP if dataset is small (<1000 vectors)
USE_HNSW = True
HNSW_M = 32  # Number of connections per node (higher = more accurate but slower)
HNSW_EF_CONSTRUCTION = 200  # Construction time/quality tradeoff
HNSW_EF_SEARCH = 50  # Search quality (higher = more accurate but slower)

def create_optimal_index(dimension: int, current_size: int = 0) -> faiss.Index:
    """Create optimal FAISS index based on dataset size"""
    if USE_HNSW and current_size > 1000:
        # Use HNSW for large datasets - much faster approximate search
        try:
            index = faiss.IndexHNSWFlat(dimension, HNSW_M)
            index.hnsw.efConstruction = HNSW_EF_CONSTRUCTION
            index.hnsw.efSearch = HNSW_EF_SEARCH
            print(f"✅ Using IndexHNSW for fast approximate search (M={HNSW_M}, efSearch={HNSW_EF_SEARCH})")
            return index
        except (AttributeError, ValueError) as e:
            # Fallback to FlatIP if HNSW is not available
            logging.warning(f"⚠️ HNSW index not available, falling back to FlatIP: {e}")
            print(f"✅ Using IndexFlatIP for exact search (HNSW not available)")
            return faiss.IndexFlatIP(dimension)
    else:
        # Use exact search for small datasets
        print(f"✅ Using IndexFlatIP for exact search (dataset size: {current_size})")
        return faiss.IndexFlatIP(dimension)

faiss_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
vector_store: Dict[int, Dict[str, Any]] = {}

def save_faiss_index() -> None:
    try:
        faiss.write_index(faiss_index, str(FAISS_INDEX_PATH))
        with open(VECTOR_STORE_PATH, "wb") as f:
            pickle.dump(vector_store, f)
        logging.info("💾 Persisted FAISS index to disk")
    except Exception as e:
        logging.warning(f"⚠️ Failed to save FAISS index: {e}")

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
        
        # Upgrade to HNSW if dataset is large and currently using FlatIP
        if USE_HNSW and faiss_index.ntotal > 1000 and isinstance(faiss_index, faiss.IndexFlatIP):
            try:
                print(f"🔄 Upgrading FAISS index to HNSW for {faiss_index.ntotal} vectors...")
                old_index = faiss_index
                old_store = vector_store.copy()
                faiss_index = create_optimal_index(EMBEDDING_DIMENSION, faiss_index.ntotal)
                # Rebuild index with existing vectors
                vectors = []
                for idx in range(old_index.ntotal):
                    vec = old_index.reconstruct(idx)
                    vectors.append(vec)
                if vectors:
                    vectors_array = np.array(vectors, dtype=np.float32)
                    faiss_index.add(vectors_array)
                vector_store = old_store
                save_faiss_index()
                print(f"✅ Upgraded to HNSW index")
            except Exception as e:
                logging.warning(f"⚠️ Failed to upgrade to HNSW index: {e}. Continuing with FlatIP.")
                # Keep using the existing FlatIP index
                pass
        
        print(f"✅ Loaded FAISS index with {faiss_index.ntotal} vectors (dimension: {faiss_index.d}, type: {type(faiss_index).__name__})")
    except Exception as e:
        print(f"⚠️ Error loading FAISS assets: {e}. Starting fresh index.")
        faiss_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
        vector_store = {}
else:
    print("📝 Starting with new FAISS index")


# ---------------------------------------------------------------------------
# Utility helpers
# ---------------------------------------------------------------------------

def normalize_vector(vec: np.ndarray) -> np.ndarray:
    vec = np.asarray(vec, dtype=np.float32)
    norm = np.linalg.norm(vec)
    if norm == 0:
        return vec
    return vec / norm


# Cache for all resume skills (loaded once, refreshed periodically)
_all_resume_skills_cache: Optional[Set[str]] = None
_all_resume_skills_cache_time: Optional[datetime] = None
_RESUME_SKILLS_CACHE_TTL = timedelta(hours=1)  # Refresh every hour

# Cache for skill extraction (24-hour TTL for aggressive caching)
_skill_extraction_cache: Dict[str, Tuple[List[str], datetime]] = {}
_SKILL_EXTRACTION_CACHE_TTL = timedelta(hours=24)

def get_all_resume_skills() -> Set[str]:
    """
    Get all unique skills from all trainer profiles in MongoDB.
    Cached for performance.
    """
    global _all_resume_skills_cache, _all_resume_skills_cache_time
    
    # Return cached if still valid
    if (_all_resume_skills_cache is not None and 
        _all_resume_skills_cache_time is not None and
        datetime.utcnow() - _all_resume_skills_cache_time < _RESUME_SKILLS_CACHE_TTL):
        return _all_resume_skills_cache
    
    try:
        client_conn = get_db_client()
        db = client_conn[db_name]
        trainer_profiles = db["trainer_profiles"]
        
        # Get all unique skills from all profiles
        pipeline = [
            {"$project": {"skills": 1}},
            {"$unwind": {"path": "$skills", "preserveNullAndEmptyArrays": False}},
            {"$group": {"_id": "$skills"}},
            {"$project": {"skill": {"$toLower": "$_id"}}}
        ]
        
        all_skills = set()
        cursor = trainer_profiles.aggregate(pipeline)
        for doc in cursor:
            skill = doc.get("skill", "").strip()
            if skill and skill not in {"n/a", "na", ""}:
                all_skills.add(skill)
        
        # Also get skill_domains
        pipeline_domains = [
            {"$project": {"skill_domains": 1}},
            {"$unwind": {"path": "$skill_domains", "preserveNullAndEmptyArrays": False}},
            {"$group": {"_id": "$skill_domains"}},
            {"$project": {"domain": {"$toLower": "$_id"}}}
        ]
        
        cursor_domains = trainer_profiles.aggregate(pipeline_domains)
        for doc in cursor_domains:
            domain = doc.get("domain", "").strip()
            if domain and domain not in {"n/a", "na", ""}:
                all_skills.add(domain)
        
        _all_resume_skills_cache = all_skills
        _all_resume_skills_cache_time = datetime.utcnow()
        logging.info(f"📚 Loaded {len(all_skills)} unique skills from all resumes")
        return all_skills
    except Exception as e:
        logging.warning(f"⚠️ Failed to load resume skills: {e}")
        return _all_resume_skills_cache or set()

def get_cached_skill_extraction(query: str) -> Optional[List[str]]:
    """
    Get cached skill extraction result if available and not expired.
    """
    global _skill_extraction_cache
    
    # Normalize query for cache key
    query_normalized = query.strip().lower()
    cache_key = hashlib.sha256(query_normalized.encode('utf-8')).hexdigest()
    
    if cache_key in _skill_extraction_cache:
        skills, timestamp = _skill_extraction_cache[cache_key]
        if datetime.utcnow() - timestamp < _SKILL_EXTRACTION_CACHE_TTL:
            return skills  # Cache hit - return immediately (no logging for performance)
        else:
            # Expired, remove from cache
            del _skill_extraction_cache[cache_key]
    
    return None  # Cache miss

def cache_skill_extraction(query: str, skills: List[str]) -> None:
    """
    Cache skill extraction result with 24-hour TTL.
    """
    global _skill_extraction_cache
    
    # Normalize query for cache key
    query_normalized = query.strip().lower()
    cache_key = hashlib.sha256(query_normalized.encode('utf-8')).hexdigest()
    
    _skill_extraction_cache[cache_key] = (skills, datetime.utcnow())
    
    # Cleanup old entries if cache is too large (keep last 1000 entries)
    if len(_skill_extraction_cache) > 1000:
        sorted_items = sorted(_skill_extraction_cache.items(), key=lambda x: x[1][1])
        for key, _ in sorted_items[:len(_skill_extraction_cache) - 1000]:
            del _skill_extraction_cache[key]

def extract_skills_from_query(query: str) -> List[str]:
    """
    Extract only REAL programming/tech skills from query, NOT job roles.
    Optimized with aggressive caching (24-hour TTL).
    
    Rules:
    - Detect only real programming/tech skills
    - Do NOT treat "data analysis", "programming", "software engineering" as skills
    - Only accept real skills that occur in resumes
    
    Examples:
    - "python developer" → ["python"]
    - "networking training" → ["networking"]
    - "cloud data engineer" → ["cloud"]
    - "AI ML Python" → ["python", "ai", "ml"]
    """
    if not query or not query.strip():
        return []
    
    # Check cache first (aggressive caching)
    cached = get_cached_skill_extraction(query)
    if cached is not None:
        return cached
    
    query_lower = query.strip().lower()
    
    # Common job role words to exclude
    job_roles = {
        "developer", "engineer", "architect", "manager", "analyst", "consultant",
        "specialist", "expert", "professional", "trainer", "instructor", "teacher",
        "programmer", "coder", "designer", "administrator", "admin", "lead", "senior",
        "junior", "associate", "director", "head", "chief", "officer", "executive",
        "training", "course", "tutorial", "workshop", "seminar", "class"
    }
    
    # Common generic terms that are NOT skills
    generic_terms = {
        "data analysis", "programming", "software engineering", "web development",
        "application development", "system administration", "project management",
        "business analysis", "quality assurance", "testing", "deployment"
    }
    
    # Get all valid skills from resumes
    valid_skills = get_all_resume_skills()
    
    # Extract potential skills from query
    words = query_lower.split()
    extracted = []
    
    # Check single words
    for word in words:
        word_clean = word.strip().rstrip(".,!?;:")
        if (word_clean and 
            word_clean not in job_roles and 
            word_clean in valid_skills):
            extracted.append(word_clean)
    
    # Check multi-word combinations (2-3 words)
    for i in range(len(words) - 1):
        bigram = f"{words[i]} {words[i+1]}".strip().rstrip(".,!?;:")
        if bigram in valid_skills and bigram not in generic_terms:
            extracted.append(bigram)
    
    for i in range(len(words) - 2):
        trigram = f"{words[i]} {words[i+1]} {words[i+2]}".strip().rstrip(".,!?;:")
        if trigram in valid_skills and trigram not in generic_terms:
            extracted.append(trigram)
    
    # Remove duplicates while preserving order
    seen = set()
    unique_extracted = []
    for skill in extracted:
        if skill not in seen:
            seen.add(skill)
            unique_extracted.append(skill)
    
    # Cache the result
    cache_skill_extraction(query, unique_extracted)
    
    logging.debug(f"🎯 Extracted skills from query '{query}': {unique_extracted}")
    return unique_extracted

def expand_skills(skills: List[str], min_terms: int = 8, max_terms: int = 12) -> List[str]:
    """
    AI-based skill expansion that returns only related skills found in actual resumes.
    
    Rules:
    - Use LLM to return only related skills, not job roles
    - All expansions MUST be validated against actual resume skills
    - If expanded skill not found in any resume, REMOVE it
    - Final expansions limited to 8-12 skills max
    """
    if not skills:
        return []
    
    # Get all valid skills from resumes
    valid_skills = get_all_resume_skills()
    
    # Combine input skills for expansion
    skills_text = ", ".join(skills)
    
    # Check cache
    cache_key = f"expand_skills::{hashlib.sha256(skills_text.encode()).hexdigest()}"
    cached = get_cached_expansion(cache_key)
    if cached:
        # Validate cached results against current resume skills
        validated = [s for s in cached if s in valid_skills]
        if len(validated) >= min_terms:
            return validated[:max_terms]
    
    prompt = f"""
    You are a technical skill expansion assistant. Given a list of programming/technical skills,
    provide ONLY related technical skills, tools, frameworks, and technologies that are commonly
    used together in real-world projects.
    
    CRITICAL RULES:
    1. Return ONLY technical skills, tools, frameworks, libraries - NOT job roles or generic terms
    2. Do NOT include job roles like "developer", "engineer", "architect", "analyst"
    3. Do NOT include generic terms like "data analysis", "programming", "software engineering"
    4. Focus on specific technologies that appear in resumes (e.g., "python", "django", "numpy", "pandas")
    5. For networking: return skills like "ccna", "ccnp", "bgp", "ospf", "routing", "switching", "firewall", "vpn"
    6. Do NOT include unrelated technologies that share substrings (e.g., if input is "networking", do NOT include ".NET")
    7. Return {min_terms}-{max_terms} related skills
    
    Examples:
    Input: ["python"]
    Output: python, django, flask, numpy, pandas, pyspark, airflow, etl, tensorflow, pytorch, scikit-learn
    
    Input: ["networking"]
    Output: networking, ccna, ccnp, bgp, ospf, routing, switching, firewall, vpn, wan, lan, tcp/ip
    
    Input: ["cloud"]
    Output: cloud, aws, azure, gcp, terraform, kubernetes, docker, devops, ci/cd
    
    Input skills: {skills_text}
    
    Provide only a comma-separated list of skills (lowercase), no explanations:
    """
    
    expanded = []
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=200,
            temperature=0.3  # Lower temperature for more consistent results
        )
        raw = response.choices[0].message.content.strip() if response and response.choices else ""
        
        # Parse response
        for part in raw.split(","):
            skill = part.strip().lower().rstrip(".,!?;:")
            if skill:
                expanded.append(skill)
    except Exception as e:
        logging.warning(f"⚠️ Skill expansion failed: {e}")
    
    # Always include original skills at the front
    for skill in skills:
        if skill.lower() not in expanded:
            expanded.insert(0, skill.lower())
    
    # CRITICAL: Validate all expanded skills against actual resume skills
    validated = []
    for skill in expanded:
        # Check if skill exists in any resume (exact match or word match)
        skill_lower = skill.lower().strip()
        if skill_lower in valid_skills:
            validated.append(skill_lower)
        else:
            # Check for word-level matches (e.g., "machine learning" matches "ml")
            words = skill_lower.split()
            if any(word in valid_skills for word in words if len(word) > 2):
                validated.append(skill_lower)
    
    # Remove duplicates while preserving order
    seen = set()
    unique_validated = []
    for skill in validated:
        if skill not in seen:
            seen.add(skill)
            unique_validated.append(skill)
            if len(unique_validated) >= max_terms:
                break
    
    # Ensure we have at least min_terms (pad with original if needed)
    if len(unique_validated) < min_terms:
        for skill in skills:
            if skill.lower() not in unique_validated:
                unique_validated.append(skill.lower())
                if len(unique_validated) >= min_terms:
                    break
    
    # Cache validated results
    cache_expansion(cache_key, unique_validated)
    
    logging.debug(f"🧩 Expanded {skills} → {len(unique_validated)} validated skills: {unique_validated[:10]}")
    return unique_validated[:max_terms]

def expand_query_with_llm(query: str, min_terms: int = 8, max_terms: int = 12) -> List[str]:
    """
    Expand the query to related skills, tools, roles, and synonyms using LLM.
    Always expand, even for single-word inputs.
    """
    query = (query or "").strip()
    if not query:
        return []
    # Use expansion cache to avoid repeated LLM calls and improve speed
    cached = get_cached_expansion(query)
    if cached:
        return cached
    prompt = f"""
    Provide a concise, comma-separated list of {min_terms}-{max_terms} related skills, tools,
    frameworks, roles, and synonyms CLOSELY and SEMANTICALLY associated with the following query.
    
    CRITICAL RULES:
    1. Only include terms that are DIRECTLY related to the query's meaning
    2. Do NOT include technologies that share substrings but are unrelated (e.g., if query is "networking", do NOT include ".NET" or "internet")
    3. Focus on semantic relationships, not substring matches
    4. For technical terms, include only technologies/frameworks that are commonly used together in the same job role
    5. Avoid generic terms that could match unrelated skills
    
    Examples:
    - Query "networking" → network administration, routing, switching, TCP/IP, LAN, WAN, CCNA, network security (NOT .NET, internet)
    - Query "python" → machine learning, data science, pandas, numpy, django, flask, AI (NOT python snake, python programming language as separate)
    - Query "java" → spring, hibernate, j2ee, enterprise software, backend (NOT javascript)
    
    Query: "{query}"
    
    Provide only the comma-separated list, no explanations:
    """
    terms: List[str] = []
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=200
        )
        raw = (
            response.choices[0].message.content.strip()
            if response and response.choices and len(response.choices) > 0
            else ""
        )
        for part in raw.split(","):
            t = part.strip().lower()
            if t:
                terms.append(t)
    except Exception as e:
        logging.warning(f"⚠️ Query expansion failed, falling back to original only: {e}")
    # Always include the original query at the front
    base = query.lower()
    if base not in terms:
        terms = [base] + terms
    # Trim to max_terms, ensure uniqueness while preserving order
    seen = set()
    unique_terms: List[str] = []
    for t in terms:
        if t not in seen:
            unique_terms.append(t)
            seen.add(t)
        if len(unique_terms) >= max_terms:
            break
    # Cache and return
    cache_expansion(query, unique_terms)
    return unique_terms


def expand_text_context(text: str) -> str:
    """
    Expand search text with domain-specific context and synonyms using AI.
    Dynamically identifies related technologies, domains, and use cases without hardcoding.
    """
    prompt = f"""
    Expand the following job or resume search query by adding semantically related keywords,
    technologies, domains, tools, frameworks, and important synonyms. 

    CRITICAL: Dynamically recognize implicit relationships between technologies and their common use cases
    without hardcoding. The AI should understand real-world technology relationships based on industry usage.

    Examples of relationships to recognize dynamically:
    - "python" is commonly used with: machine learning, data science, AI, artificial intelligence, 
      deep learning, neural networks, data analysis, pandas, numpy, TensorFlow, PyTorch, scikit-learn,
      automation, web development, Django, Flask
    - "AI", "ML", "machine learning", "aiml", "AI/ML", "artificial intelligence" are commonly used with: 
      Python, data science, deep learning, neural networks, data analysis, TensorFlow, PyTorch, 
      computer vision, NLP, natural language processing
    - "data science" is commonly used with: Python, R, machine learning, AI, statistical analysis, 
      data analysis, pandas, numpy, matplotlib, Jupyter
    - "react" is commonly used with: JavaScript, frontend, web development, UI, user interface,
      single page application, SPA, Redux, Node.js, TypeScript
    - "java" is commonly used with: enterprise software, backend, Spring, Spring Boot, microservices, 
      Android, J2EE, Hibernate
    - And any other technology relationships based on real-world usage patterns

    Important: Recognize variations like "aiml", "AI/ML", "ai ml", "machine learning" as equivalent.
    Also recognize that technologies commonly used together in industry should be cross-referenced.

    Focus on technologies, tools, frameworks, and application domains that are commonly used together.
    Keep the result under 200 words and make it natural and comprehensive.

    Input query:
    {text}

    Expanded query (add related terms, technologies, domains, and synonyms dynamically):
    """
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "user", "content": prompt}
            ],
            max_tokens=400  # Increased to allow more context
        )
        expanded = (
            response.choices[0].message.content.strip()
            if response and response.choices and len(response.choices) > 0
            else ""
        )
        expanded = expanded or text
        logging.warning(f"🧠 Expanded Context: {expanded[:300]}...")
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

    def format_list_field(field_value, field_name: str = "") -> str:
        """Format a field that can be a string, list of strings, or list of dicts"""
        if not field_value:
            return ""
        
        if isinstance(field_value, str):
            return field_value
        
        if isinstance(field_value, dict):
            # Format dict as a readable string
            parts_list = []
            if field_value.get("degree"):
                parts_list.append(f"Degree: {field_value['degree']}")
            if field_value.get("institution"):
                parts_list.append(f"Institution: {field_value['institution']}")
            if field_value.get("duration"):
                parts_list.append(f"Duration: {field_value['duration']}")
            if field_value.get("CGPA"):
                parts_list.append(f"CGPA: {field_value['CGPA']}")
            return ", ".join(parts_list) if parts_list else str(field_value)
        
        if isinstance(field_value, list):
            formatted_items = []
            for item in field_value:
                if isinstance(item, str):
                    formatted_items.append(item)
                elif isinstance(item, dict):
                    # Format dict item
                    item_parts = []
                    if item.get("degree"):
                        item_parts.append(f"Degree: {item['degree']}")
                    if item.get("institution"):
                        item_parts.append(f"Institution: {item['institution']}")
                    if item.get("duration"):
                        item_parts.append(f"Duration: {item['duration']}")
                    if item.get("CGPA"):
                        item_parts.append(f"CGPA: {item['CGPA']}")
                    formatted_items.append(", ".join(item_parts) if item_parts else str(item))
                else:
                    formatted_items.append(str(item))
            return ", ".join(formatted_items)
        
        return str(field_value)

    def format_string_list(field_value) -> str:
        """Format a list field that should contain strings"""
        if not field_value:
            return ""
        if isinstance(field_value, str):
            return field_value
        if isinstance(field_value, list):
            return ", ".join(str(item) for item in field_value if item)
        return str(field_value)

    if skills:
        parts.append("Skills: " + format_string_list(skills))
    if companies:
        parts.append("Companies: " + format_string_list(companies))
    if clients:
        parts.append("Clients: " + format_string_list(clients))
    if education:
        formatted_education = format_list_field(education)
        if formatted_education:
            parts.append("Education: " + formatted_education)
    if certifications:
        parts.append("Certifications: " + format_string_list(certifications))
    if current_company:
        parts.append(f"Current company: {current_company}")
    if location:
        parts.append(f"Location: {location}")
    if experience_years is not None:
        parts.append(f"Experience years: {experience_years}")

    parts.append(raw_text or "")
    composite = " ".join(parts)
    return composite.strip()


# Strategy 7: Embedding cache for text search
_embedding_cache: Dict[str, Tuple[np.ndarray, datetime]] = {}
EMBEDDING_CACHE_TTL_HOURS = 24 * 7  # 7 days
_expansion_cache: Dict[str, Tuple[List[str], datetime]] = {}
EXPANSION_CACHE_TTL_HOURS = 24 * 3  # 3 days

def get_cached_embedding(text: str) -> Optional[np.ndarray]:
    """Get cached embedding if available and not expired"""
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    if text_hash in _embedding_cache:
        embedding, timestamp = _embedding_cache[text_hash]
        if datetime.utcnow() - timestamp < timedelta(hours=EMBEDDING_CACHE_TTL_HOURS):
            return embedding  # Cache hit - return immediately (no logging for performance)
        else:
            del _embedding_cache[text_hash]
    return None

def cache_embedding(text: str, embedding: np.ndarray) -> None:
    """Cache embedding with timestamp"""
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    _embedding_cache[text_hash] = (embedding, datetime.utcnow())
    # Limit cache size
    if len(_embedding_cache) > MAX_CACHE_ENTRIES:
        # Remove oldest entries
        sorted_items = sorted(_embedding_cache.items(), key=lambda x: x[1][1])
        for key, _ in sorted_items[:len(_embedding_cache) - MAX_CACHE_ENTRIES]:
            del _embedding_cache[key]

def get_cached_expansion(query: str) -> Optional[List[str]]:
    """Get cached expansion terms if available and not expired"""
    qhash = hashlib.sha256((query or "").strip().lower().encode("utf-8")).hexdigest()
    entry = _expansion_cache.get(qhash)
    if not entry:
        return None
    terms, ts = entry
    if datetime.utcnow() - ts < timedelta(hours=EXPANSION_CACHE_TTL_HOURS):
        return terms
    else:
        _expansion_cache.pop(qhash, None)
        return None

def cache_expansion(query: str, terms: List[str]) -> None:
    """Cache expansion terms with timestamp"""
    qhash = hashlib.sha256((query or "").strip().lower().encode("utf-8")).hexdigest()
    _expansion_cache[qhash] = (terms, datetime.utcnow())

def clear_embedding_cache() -> None:
    """
    Clear the embedding cache.
    Should be called after new resumes are uploaded to ensure search results
    reflect the updated database with new potential matches.
    """
    global _embedding_cache
    cache_size = len(_embedding_cache)
    _embedding_cache.clear()
    logging.info(f"🗑️ Cleared embedding cache ({cache_size} entries) - new resumes may have better matches")

def clear_all_caches() -> Dict[str, int]:
    """
    Clear ALL caches: embedding, expansion, and skill extraction.
    Returns a summary of how many entries were cleared from each cache.
    """
    global _embedding_cache, _expansion_cache, _skill_extraction_cache, _all_resume_skills_cache
    
    embedding_size = len(_embedding_cache)
    expansion_size = len(_expansion_cache)
    skill_extraction_size = len(_skill_extraction_cache)
    resume_skills_size = len(_all_resume_skills_cache) if _all_resume_skills_cache else 0
    
    _embedding_cache.clear()
    _expansion_cache.clear()
    _skill_extraction_cache.clear()
    _all_resume_skills_cache = set()
    
    logging.info(f"🗑️ Cleared ALL caches: embedding={embedding_size}, expansion={expansion_size}, skill_extraction={skill_extraction_size}, resume_skills={resume_skills_size}")
    
    return {
        "embedding_cache_cleared": embedding_size,
        "expansion_cache_cleared": expansion_size,
        "skill_extraction_cache_cleared": skill_extraction_size,
        "resume_skills_cache_cleared": resume_skills_size,
        "total_cleared": embedding_size + expansion_size + skill_extraction_size + resume_skills_size
    }

def generate_embedding(text: str, use_cache: bool = True, use_expansion: bool = True) -> np.ndarray:
    """
    Generate embedding with caching support and optional context expansion
    
    Args:
        text: Input text to embed
        use_cache: Whether to use cached embeddings
        use_expansion: Whether to expand context for better matching (improves scores from 50-60 to 90-100)
    """
    try:
        # Strategy 7: Check cache first
        if use_cache:
            cached = get_cached_embedding(text)
            if cached is not None:
                return cached
        
        # Step 1: Expand text context for better semantic matching (backward-compatible path)
        expanded = expand_text_context(text) if use_expansion else text
        
        # Step 2: Generate embedding from expanded text
        response = client.embeddings.create(model=EMBEDDING_MODEL, input=[expanded])
        embedding = response.data[0].embedding
        embedding_vector = normalize_vector(np.array(embedding, dtype=np.float32))
        
        # Cache the embedding
        if use_cache:
            cache_embedding(text, embedding_vector)
        
        return embedding_vector
    except Exception as e:
        error_msg = str(e)
        if "api_key" in error_msg.lower() or "401" in error_msg or "invalid" in error_msg.lower():
            logging.error(f"❌ OpenAI API key error: {error_msg}")
            raise ValueError(f"OpenAI API key error: {error_msg}. Please check your OPENAI_API_KEY environment variable.")
        raise


def rescale_score(distance: float) -> float:
    """
    Convert cosine-based distance into a 0–100 score.
    Simplified: score ≈ similarity * 100 (similarity = 1 - distance), clamped to [0, 100].
    """
    if distance is None:
        return 0.0
    # Clamp and convert to similarity
    distance = max(0.0, min(1.0, float(distance)))
    similarity = 1.0 - distance
    return round(max(0.0, min(100.0, similarity * 100.0)), 2)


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
    embedding = generate_embedding(composite_text, use_cache=False)  # Don't cache resume embeddings

    existing_idx = None
    for idx, stored in vector_store.items():
        if stored.get("id") == vector_id:
            existing_idx = idx
            break

    if existing_idx is not None:
        # Remove old vector from index
        if isinstance(faiss_index, faiss.IndexHNSWFlat):
            # HNSW doesn't support direct removal, need to rebuild or mark as deleted
            # For now, we'll just update the vector_store mapping
            pass
        else:
            # For FlatIP, we can't easily remove, so we'll just update the mapping
            pass
        del vector_store[existing_idx]

    # Add new vector
    if faiss_index.ntotal == 0 and USE_HNSW:
        # Upgrade to HNSW if we're starting fresh and have more than 1000 vectors expected
        # For now, we'll add and upgrade later if needed
        pass
    
    faiss_index.add(embedding.reshape(1, -1))
    current_idx = faiss_index.ntotal - 1
    vector_store[current_idx] = {"id": vector_id, "metadata": metadata}
    logging.info(f"➕ Indexed vector for ID: {vector_id} (index={current_idx})")
    save_faiss_index()


def perform_faiss_search(
    embedding: np.ndarray,
    top_k: int = 10,
    filter_ids: Optional[Set[str]] = None,
    expanded_skills: Optional[List[str]] = None,
    mandatory_skill: Optional[str] = None,
    original_query: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    COMPLETE REWRITE: Enhanced FAISS Search with Advanced Scoring (BOOSTED)
    
    Scoring Algorithm (INCREASED for higher match percentages):
    - Base Score: Cosine similarity * 100 (0-100)
    - Base Score Boost: +10-20 for decent similarity (>0.3)
    - Skill Overlap Bonus: (matched_expanded_skills / total_expanded_skills) * 50 (increased from 30)
    - Mandatory Skill Bonus: +20 if mandatory skill present (increased from 10)
    - Experience Boost: min(experience_years * 1.0, 10) (increased from 0.5 per year, max 5)
    - Final Score: min(100, base + boost + overlap + mandatory + experience)
    
    Args:
        embedding: Query embedding vector
        top_k: Number of results to return
        filter_ids: Pre-filtered profile_ids (from MongoDB mandatory skill filter)
        expanded_skills: Expanded skills for overlap calculation
        mandatory_skill: Primary skill that must be present (for bonus)
        original_query: Original query text
    """
    if faiss_index.ntotal == 0:
        logging.warning("⚠️ FAISS index empty.")
        return []

    embedding = embedding.reshape(1, -1)
    # Calculate search size based on filter_ids
    if filter_ids:
        search_size = min(len(filter_ids), max(top_k * 3, 200))
    else:
        search_size = max(top_k * 3, 150)
    search_size = min(faiss_index.ntotal, search_size)
    
    # Adjust search parameters for HNSW
    if isinstance(faiss_index, faiss.IndexHNSWFlat):
        original_ef = faiss_index.hnsw.efSearch
        if filter_ids:
            faiss_index.hnsw.efSearch = min(HNSW_EF_SEARCH * 2, 200)
        distances, indices = faiss_index.search(embedding, search_size)
        faiss_index.hnsw.efSearch = original_ef
    else:
        distances, indices = faiss_index.search(embedding, search_size)

    results: List[Dict[str, Any]] = []
    seen_ids = set()
    mandatory_skill_lower = mandatory_skill.lower().strip() if mandatory_skill else None

    # Process results in order (FAISS returns sorted by similarity, highest first)
    for position, (idx, raw_score) in enumerate(zip(indices[0], distances[0])):
        if idx < 0 or idx not in vector_store:
            continue

        entry = vector_store[idx]
        vector_id = entry["id"]

        # Apply pre-filter if provided
        if filter_ids is not None and vector_id not in filter_ids:
            continue

        if vector_id in seen_ids:
            continue
        seen_ids.add(vector_id)

        # Compute similarity from raw_score
        similarity = float(raw_score)
        similarity = max(-1.0, min(1.0, similarity))
        
        # Base score from cosine similarity (0-100)
        base_score = round((similarity * 100.0), 2)
        
        # Get profile skills and metadata
        metadata = entry.get("metadata", {})
        skills = metadata.get("skills", []) or []
        domains = metadata.get("skill_domains", []) or []
        experience_years = metadata.get("experience_years") or 0
        
        # Normalize skills for matching
        skill_set = {str(s).strip().lower() for s in skills if s}
        domain_set = {str(d).strip().lower() for d in domains if d}
        combined_profile_skills = skill_set.union(domain_set)
        
        # Calculate skill overlap bonus (INCREASED for higher match percentages)
        overlap_bonus = 0.0
        if expanded_skills and len(expanded_skills) > 0:
            try:
                expanded_set = {s.strip().lower() for s in expanded_skills if s}
                matched_skills = expanded_set.intersection(combined_profile_skills)
                overlap_ratio = len(matched_skills) / len(expanded_skills) if expanded_skills else 0.0
                # INCREASED: From 30 to 50 for higher match percentages
                overlap_bonus = overlap_ratio * 50.0
            except Exception as e:
                logging.debug(f"Overlap bonus calculation skipped: {e}")
        
        # Mandatory skill bonus (INCREASED for higher match percentages)
        mandatory_bonus = 0.0
        if mandatory_skill_lower:
            # Check if mandatory skill exists in profile
            if (mandatory_skill_lower in combined_profile_skills or
                any(mandatory_skill_lower in s for s in combined_profile_skills) or
                any(mandatory_skill_lower in d for d in combined_profile_skills)):
                # INCREASED: From 10 to 20 for higher match percentages
                mandatory_bonus = 20.0
        
        # Experience boost (INCREASED for higher match percentages)
        # INCREASED: From 0.5 per year to 1.0 per year, max from 5 to 10
        experience_boost = min(10.0, float(experience_years) * 1.0) if experience_years else 0.0
        
        # Base score boost: If similarity is decent (>0.3), add a minimum boost
        # This ensures profiles with reasonable similarity get higher scores
        base_score_boost = 0.0
        if similarity > 0.3:
            # Add 10-20 points boost for decent similarity
            base_score_boost = min(20.0, (similarity - 0.3) * 50.0)
        
        # Final score calculation (with increased bonuses)
        final_score = min(100.0, base_score + overlap_bonus + mandatory_bonus + experience_boost + base_score_boost)
        score = round(final_score, 2)

        results.append({
            "id": vector_id,
            "score": score,
            "similarity": round(similarity, 4),
            "metadata": metadata,
            "rank": position + 1,
            "overlap_bonus": round(overlap_bonus, 2),
            "mandatory_bonus": round(mandatory_bonus, 2),
            "experience_boost": round(experience_boost, 2),
        })
        
        # Stop if we have enough results
        if len(results) >= top_k:
            break

    # Sort by score (highest first)
    results.sort(key=lambda x: x.get("score", 0), reverse=True)
    
    logging.debug(f"🔍 FAISS search returned {len(results)} results (sorted by score, highest first)")
    return results


def query_vector(
    text: str, 
    top_k: int = 10, 
    filter_ids: Optional[Set[str]] = None, 
    mandatory_skill: Optional[str] = None,
    expanded_skills: Optional[List[str]] = None
) -> Tuple[np.ndarray, List[Dict[str, Any]]]:
    """
    COMPLETE REWRITE: Hybrid Search Pipeline
    
    Phase 1: Extract & Expand Skills
    Phase 2: Generate Semantic Embedding from Expanded Skills
    Phase 3: FAISS Search on Pre-filtered Profiles
    Phase 4: Score with Skill Overlap + Mandatory Skill Bonus
    
    Args:
        text: Query text
        top_k: Number of results
        filter_ids: Pre-filtered profile_ids from MongoDB (mandatory skill filter)
        mandatory_skill: The primary skill that must be present (for bonus scoring)
        expanded_skills: Pre-expanded skills (if None, will expand from text)
    
    Returns:
        Tuple of (embedding, results)
    """
    logging.debug(f"🔍 HYBRID SEARCH: Starting search for '{text}'")
    
    # STEP 1: Extract skills from query
    if not expanded_skills:
        extracted_skills = extract_skills_from_query(text)
        logging.debug(f"📋 STEP 1 - Extracted skills: {extracted_skills}")
        
        if not extracted_skills:
            # Fallback: use original query if no skills extracted
            logging.warning(f"⚠️ No skills extracted from '{text}', using original query")
            extracted_skills = [text.lower().strip()]
        
        # STEP 2: Expand skills (AI-based, validated against resumes)
        expanded_skills = expand_skills(extracted_skills, min_terms=10, max_terms=15)
        logging.debug(f"🧩 STEP 2 - Expanded skills ({len(expanded_skills)}): {expanded_skills[:10]}")
    else:
        logging.debug(f"🧩 STEP 2 - Using provided expanded skills ({len(expanded_skills)}): {expanded_skills[:10]}")
    
    # STEP 3: Generate semantic embedding from expanded skills
    # Combine all expanded skills into a single query for better semantic matching
    sorted_skills = sorted([s for s in expanded_skills if s])
    combined_query = " ".join(sorted_skills)
    
    # Cache key for combined query
    cache_key = f"__combined__::{hashlib.sha256('|'.join(sorted_skills).encode('utf-8')).hexdigest()}"
    cached = get_cached_embedding(cache_key)
    if cached is not None:
        embedding = cached
        logging.debug(f"💾 STEP 3 - Using cached embedding for expanded query")
    else:
        embedding = generate_single_embedding(combined_query)
        cache_embedding(cache_key, embedding)
        logging.debug(f"🔄 STEP 3 - Generated new embedding for expanded query")
    
    # STEP 4: FAISS search with adaptive top_k
    if filter_ids:
        filter_size = len(filter_ids)
        # Adjust search size based on filter size
        if filter_size < 50:
            search_top_k = min(filter_size, max(top_k * 3, 100))
        elif filter_size < 200:
            search_top_k = min(filter_size, max(top_k * 2, 100))
        else:
            search_top_k = min(filter_size, max(top_k * 2, 150))
    else:
        search_top_k = max(top_k * 3, 150)
    
    logging.debug(f"🔎 STEP 4 - FAISS search: top_k={search_top_k}, filter_ids={len(filter_ids) if filter_ids else 0}")
    
    # STEP 5: Perform FAISS search with enhanced scoring
    results = perform_faiss_search(
        embedding,
        top_k=search_top_k,
        filter_ids=filter_ids,
        expanded_skills=expanded_skills,
        mandatory_skill=mandatory_skill,
        original_query=text,
    )
    
    # STEP 6: Trim to requested top_k
    final_results = results[:top_k]
    logging.debug(f"✅ STEP 6 - Returning {len(final_results)} results (requested {top_k})")
    
    return embedding, final_results


def generate_single_embedding(text: str) -> np.ndarray:
    """
    Generate ONE normalized embedding for a single text (no expansion).
    Uses cache if available.
    """
    # Check cache first
    cached = get_cached_embedding(text)
    if cached is not None:
        return cached
    
    response = client.embeddings.create(model=EMBEDDING_MODEL, input=[text])
    embedding = response.data[0].embedding
    embedding_array = normalize_vector(np.array(embedding, dtype=np.float32))
    
    # Cache the result
    cache_embedding(text, embedding_array)
    
    return embedding_array

def generate_embeddings_batch(texts: List[str]) -> List[np.ndarray]:
    """
    Generate embeddings for multiple texts in ONE batch API call.
    Uses cache for individual texts, only generates embeddings for cache misses.
    
    Args:
        texts: List of text strings to embed
        
    Returns:
        List of normalized embedding vectors (same order as input texts)
    """
    if not texts:
        return []
    
    # Check cache for each text
    cached_embeddings: Dict[int, np.ndarray] = {}
    texts_to_embed: List[Tuple[int, str]] = []
    
    for idx, text in enumerate(texts):
        cached = get_cached_embedding(text)
        if cached is not None:
            cached_embeddings[idx] = cached
        else:
            texts_to_embed.append((idx, text))
    
    # Log cache statistics
    cache_hits = len(cached_embeddings)
    cache_misses = len(texts_to_embed)
    if cache_hits > 0:
        logging.info(f"💾 Batch embedding: {cache_hits}/{len(texts)} cache hits")
    if cache_misses > 0:
        logging.info(f"🔄 Batch embedding: {cache_misses}/{len(texts)} cache misses, generating...")
    
    # Generate embeddings for cache misses in one batch call
    new_embeddings: Dict[int, np.ndarray] = {}
    if texts_to_embed:
        try:
            # Extract just the text strings for batch API call
            texts_list = [text for _, text in texts_to_embed]
            
            # Single batch API call
            response = client.embeddings.create(
                model=EMBEDDING_MODEL,
                input=texts_list
            )
            
            # Process results and cache them
            for (idx, text), embedding_data in zip(texts_to_embed, response.data):
                embedding = embedding_data.embedding
                embedding_array = normalize_vector(np.array(embedding, dtype=np.float32))
                new_embeddings[idx] = embedding_array
                
                # Cache each embedding individually
                cache_embedding(text, embedding_array)
            
            logging.info(f"✅ Batch embedding: Generated {len(new_embeddings)} embeddings in 1 API call")
        except Exception as e:
            logging.error(f"❌ Batch embedding failed: {e}")
            # Fallback: generate individually (slower but more reliable)
            for idx, text in texts_to_embed:
                try:
                    embedding_array = generate_single_embedding(text)
                    new_embeddings[idx] = embedding_array
                except Exception as e2:
                    logging.error(f"❌ Failed to generate embedding for text {idx}: {e2}")
                    # Use zero vector as fallback
                    new_embeddings[idx] = np.zeros(EMBEDDING_DIMENSION, dtype=np.float32)
    
    # Combine cached and new embeddings in correct order
    result = []
    for idx in range(len(texts)):
        if idx in cached_embeddings:
            result.append(cached_embeddings[idx])
        elif idx in new_embeddings:
            result.append(new_embeddings[idx])
        else:
            # Fallback: zero vector if something went wrong
            logging.warning(f"⚠️ Missing embedding for text {idx}, using zero vector")
            result.append(np.zeros(EMBEDDING_DIMENSION, dtype=np.float32))
    
    return result


def build_combined_embedding(query: str, use_cache: bool = True) -> np.ndarray:
    """
    Always expand the query, embed each term, weighted-average, and normalize.
    Weights:
      - original term: 1.0
      - expanded terms: 0.7
    """
    terms = expand_query_with_llm(query)
    if not terms:
        return generate_single_embedding(query)
    vectors: List[np.ndarray] = []
    weights: List[float] = []
    for term in terms:
        vec = get_cached_embedding(term) if use_cache else None
        if vec is None:
            try:
                vec = generate_single_embedding(term)
                if use_cache:
                    cache_embedding(term, vec)
            except Exception as e:
                logging.warning(f"⚠️ Embedding failed for term '{term}': {e}")
                continue
        vectors.append(vec)
        # First term is the original base query (expand_query_with_llm prepends it)
        weights.append(1.0 if term == terms[0] else 0.7)
    if not vectors:
        return generate_single_embedding(query)
    w = np.array(weights, dtype=np.float32).reshape(-1, 1)
    avg = np.sum(np.array(vectors, dtype=np.float32) * w, axis=0) / max(1e-6, float(np.sum(weights)))
    return normalize_vector(avg)


def build_combined_embedding_from_terms(terms: List[str], use_cache: bool = True) -> np.ndarray:
    """
    Build a combined embedding from a precomputed expanded term list.
    Uses same weighting as build_combined_embedding.
    """
    if not terms:
        return normalize_vector(np.zeros((EMBEDDING_DIMENSION,), dtype=np.float32))
    vectors: List[np.ndarray] = []
    weights: List[float] = []
    for idx, term in enumerate(terms):
        vec = get_cached_embedding(term) if use_cache else None
        if vec is None:
            try:
                vec = generate_single_embedding(term)
                if use_cache:
                    cache_embedding(term, vec)
            except Exception as e:
                logging.warning(f"⚠️ Embedding failed for term '{term}': {e}")
                continue
        vectors.append(vec)
        weights.append(1.0 if idx == 0 else 0.7)
    if not vectors:
        return normalize_vector(np.zeros((EMBEDDING_DIMENSION,), dtype=np.float32))
    w = np.array(weights, dtype=np.float32).reshape(-1, 1)
    avg = np.sum(np.array(vectors, dtype=np.float32) * w, axis=0) / max(1e-6, float(np.sum(weights)))
    return normalize_vector(avg)


def embed_terms(terms: List[str], use_cache: bool = True) -> List[np.ndarray]:
    """
    Embed a list of terms with caching, returning normalized vectors.
    """
    vectors: List[np.ndarray] = []
    for term in terms:
        vec = get_cached_embedding(term) if use_cache else None
        if vec is None:
            try:
                vec = generate_single_embedding(term)
                if use_cache:
                    cache_embedding(term, vec)
            except Exception as e:
                logging.warning(f"⚠️ Embedding failed for term '{term}': {e}")
                vec = None
        if vec is not None:
            vectors.append(vec)
    return vectors


def get_vector_store_ids() -> Set[str]:
    """
    Return the set of vector IDs present in the in-memory vector_store.
    """
    return {entry.get("id") for entry in vector_store.values() if entry.get("id")}


def compute_vector_integrity() -> Dict[str, Any]:
    """
    Compute integrity between FAISS vectors and Mongo trainer profiles.
    Returns a dict with counts and id lists.
    """
    report: Dict[str, Any] = {
        "total_mongo_profiles": 0,
        "total_faiss_vectors": 0,
        "orphan_vectors": [],
        "profiles_missing_vectors": [],
    }
    try:
        client = get_db_client()
        db = client[db_name]
        profiles = db["trainer_profiles"]
        mongo_ids = {doc["profile_id"] for doc in profiles.find({}, {"_id": 0, "profile_id": 1}) if doc.get("profile_id")}
        faiss_ids = get_vector_store_ids()
        report["total_mongo_profiles"] = len(mongo_ids)
        report["total_faiss_vectors"] = len(faiss_ids)
        report["orphan_vectors"] = sorted([vid for vid in faiss_ids if vid not in mongo_ids])
        report["profiles_missing_vectors"] = sorted([pid for pid in mongo_ids if pid not in faiss_ids])
        return report
    except Exception as e:
        logging.warning(f"⚠️ Integrity computation failed: {e}")
        return report


def repair_vector_index() -> Dict[str, Any]:
    """
    Repair FAISS–Mongo integrity.
    - Remove orphan vectors (rebuild index without them)
    - Re-embed missing trainers and add vectors
    - Save index to disk
    """
    summary: Dict[str, Any] = {"removed_orphans": 0, "embedded_missing": 0, "success": False, "errors": 0}
    try:
        global faiss_index, vector_store
        client = get_db_client()
        db = client[db_name]
        profiles = db["trainer_profiles"]
        # Compute sets
        mongo_ids = {doc["profile_id"] for doc in profiles.find({}, {"_id": 0, "profile_id": 1}) if doc.get("profile_id")}
        faiss_ids = get_vector_store_ids()
        orphan_ids = {vid for vid in faiss_ids if vid not in mongo_ids}
        missing_ids = {pid for pid in mongo_ids if pid not in faiss_ids}

        # Rebuild index without orphans
        if orphan_ids:
            kept_vectors: List[np.ndarray] = []
            kept_metadata: List[Dict[str, Any]] = []
            for idx, entry in sorted(vector_store.items(), key=lambda x: x[0]):
                vid = entry[1].get("id")
                if not vid or vid in orphan_ids:
                    continue
                try:
                    vec = faiss_index.reconstruct(idx)
                    kept_vectors.append(vec)
                    kept_metadata.append(entry[1])
                except Exception:
                    continue
            # Build new index
            new_index = create_optimal_index(EMBEDDING_DIMENSION, current_size=len(kept_vectors))
            if kept_vectors:
                arr = np.array(kept_vectors, dtype=np.float32)
                new_index.add(arr)
            # Rebuild vector_store mapping
            new_mapping: Dict[int, Dict[str, Any]] = {}
            for new_idx, meta in enumerate(kept_metadata):
                new_mapping[new_idx] = meta
            faiss_index = new_index
            vector_store = new_mapping
            summary["removed_orphans"] = len(orphan_ids)

        # Embed missing ids and add
        if missing_ids:
            for pid in missing_ids:
                try:
                    profile = profiles.find_one({"profile_id": pid})
                    if not profile:
                        continue
                    text = build_resume_composite_text(profile.get("raw_text", "") or "", profile)
                    upsert_vector(
                        pid,
                        text,
                        {
                            "profile_id": pid,
                            "email": profile.get("email"),
                            "name": profile.get("name"),
                            "skills": profile.get("skills", []),
                            "skill_domains": profile.get("skill_domains", []),
                            "education": profile.get("education", []),
                            "certifications": profile.get("certifications", []),
                            "companies": profile.get("companies", []),
                            "clients": profile.get("clients", []),
                            "experience_years": profile.get("experience_years"),
                            "location": profile.get("location"),
                        },
                    )
                    summary["embedded_missing"] += 1
                except Exception as e:
                    summary["errors"] += 1
                    logging.warning(f"⚠️ Failed embedding for missing profile {pid}: {e}")

        save_faiss_index()
        summary["success"] = True
        return summary
    except Exception as e:
        summary["success"] = False
        summary["errors"] += 1
        logging.warning(f"⚠️ repair_vector_index failed: {e}")
        return summary


def _compose_profile_semantic_text(metadata: Dict[str, Any]) -> str:
    """
    Build a compact text summary from profile metadata for semantic reranking.
    """
    skills = metadata.get("skills") or []
    domains = metadata.get("skill_domains") or []
    companies = metadata.get("companies") or []
    roles = metadata.get("roles") or []  # optional
    parts: List[str] = []
    if skills:
        parts.append("skills: " + ", ".join([str(s) for s in skills if s]))
    if domains:
        parts.append("domains: " + ", ".join([str(d) for d in domains if d]))
    if roles:
        parts.append("roles: " + ", ".join([str(r) for r in roles if r]))
    if companies:
        parts.append("companies: " + ", ".join([str(c) for c in companies if c]))
    return " | ".join(parts) if parts else ""


def _cosine_from_unit(vec_a: np.ndarray, vec_b: np.ndarray) -> float:
    """
    Compute cosine similarity for two normalized vectors.
    """
    try:
        return float(np.dot(vec_a, vec_b))
    except Exception:
        return 0.0


def rerank_results_with_profile_semantics(query_embedding: np.ndarray, results: List[Dict[str, Any]], top_k: int) -> List[Dict[str, Any]]:
    """
    Re-score top candidates using semantic skill matching and keyword boosts.
    final_score = (faiss_similarity * 60) + (semantic_skill_match_score * 30) + (keyword_boost * 10)
    Returns top_k items with updated 'score', plus matched_skills/missing_skills in metadata.
    """
    if not results:
        return results
    # Consider up to 20 for rerank to limit API usage
    candidates = results[: min(20, len(results))]
    enriched: List[Dict[str, Any]] = []
    # We need expanded query terms to compute semantic skill match; infer from cache keys of query_embedding is not trivial.
    # Instead, use a light-weight approximation: derive top terms by reusing expansion function on the raw text stored in cache is not accessible here.
    # As a pragmatic approach, compute semantic score using profile skills vs query_embedding via a proxy:
    # - Build embeddings for profile skills (cached)
    # - For each skill vector s, similarity = dot(query_embedding, s)
    # - semantic_skill_match_score = average of top-N similarities (N= min(5, len(skills)))
    for item in candidates:
        metadata = item.get("metadata") or {}
        skills = metadata.get("skills") or []
        faiss_sim = float(item.get("similarity", 0.0))
        # Compute semantic skill match: average of top similarities of profile skills to query embedding
        skill_sims: List[float] = []
        matched_skills: List[str] = []
        try:
            for skill in skills:
                vec = get_cached_embedding(skill)
                if vec is None:
                    vec = generate_single_embedding(skill)
                    cache_embedding(skill, vec)
                sim = _cosine_from_unit(query_embedding, vec)
                # threshold for "matched skill"
                if sim >= 0.75:
                    matched_skills.append(skill)
                # clamp to [0,1] for averaging
                skill_sims.append(max(0.0, min(1.0, float(sim))))
        except Exception as e:
            logging.warning(f"⚠️ Skill semantic match computation failed: {e}")
        top_n = sorted(skill_sims, reverse=True)[: max(1, min(5, len(skill_sims)))]
        semantic_avg = float(sum(top_n) / len(top_n)) if top_n else 0.0
        # keyword boost if exact query term present in skills
        keyword_boost = 10.0 if (metadata.get("skills") and isinstance(metadata.get("skills"), list) and any(isinstance(s, str) and s.lower().strip() == metadata.get("metadata_query", "").lower().strip() for s in metadata.get("skills"))) else 0.0
        # final score per formula
        final_score = max(0.0, min(100.0, faiss_sim * 60.0 + semantic_avg * 30.0 + keyword_boost))
        item_enriched = {
            **item,
            "final_similarity": faiss_sim,
            "score": round(final_score, 2),
            "semantic_skill_score": round(semantic_avg * 100.0, 2),
            "matched_skills": matched_skills,
        }
        enriched.append(item_enriched)
    # Sort by final score desc
    enriched.sort(key=lambda x: x.get("score", 0.0), reverse=True)
    # Respect requested top_k for final cut
    trimmed = enriched[:top_k]
    # Reassign rank after rerank
    for idx, itm in enumerate(trimmed, start=1):
        itm["rank"] = idx
    return trimmed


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


def repair_missing_vectors() -> Dict[str, Any]:
    """
    Controlled repair of missing FAISS vectors.
    
    Fetches all trainer_profiles sorted by created_at ascending.
    For each profile:
    - If vector exists → increment consecutive_existing
    - If vector missing → generate embedding, add to FAISS, reset consecutive_existing = 0
    - STOP if consecutive_existing >= 5
    
    Returns summary with: checked, added_vectors, skipped_existing, stopped_after_consecutive
    """
    summary: Dict[str, Any] = {
        "checked": 0,
        "added_vectors": 0,
        "skipped_existing": 0,
        "stopped_after_consecutive": False,
        "success": False,
        "errors": []
    }
    
    try:
        global faiss_index, vector_store
        client = get_db_client()
        db = client[db_name]
        profiles = db["trainer_profiles"]
        
        # Get all existing vector IDs from FAISS
        faiss_ids = get_vector_store_ids()
        
        # Fetch all trainer_profiles sorted by created_at ascending
        # Use _id as fallback if created_at doesn't exist
        try:
            cursor = profiles.find({}).sort("created_at", 1)  # 1 = ascending
        except Exception:
            # Fallback to _id if created_at field doesn't exist or causes error
            cursor = profiles.find({}).sort("_id", 1)
        
        consecutive_existing = 0
        checked = 0
        
        for profile in cursor:
            checked += 1
            profile_id = profile.get("profile_id")
            
            if not profile_id:
                continue
            
            # Check if FAISS already has a vector for this profile_id
            if profile_id in faiss_ids:
                # Vector exists → increment consecutive_existing
                consecutive_existing += 1
                summary["skipped_existing"] += 1
                
                # STOP if consecutive_existing >= 5
                if consecutive_existing >= 5:
                    summary["stopped_after_consecutive"] = True
                    logging.info(f"🛑 Stopped repair after {consecutive_existing} consecutive existing vectors")
                    break
            else:
                # Vector missing → generate embedding and add to FAISS
                try:
                    # Reset consecutive_existing when we find a missing vector
                    consecutive_existing = 0
                    
                    # Read stored resume text from DB
                    raw_text = profile.get("raw_text", "") or ""
                    
                    # Build composite text from profile data
                    composite_text = build_resume_composite_text(raw_text, profile)
                    
                    if not composite_text.strip():
                        logging.warning(f"⚠️ No text available for profile {profile_id}, skipping")
                        summary["errors"].append(f"Profile {profile_id}: No text available")
                        continue
                    
                    # Generate embedding (use generate_single_embedding for direct embedding without expansion)
                    embedding = generate_single_embedding(composite_text)
                    
                    # Add vector + profile_id to FAISS
                    faiss_index.add(embedding.reshape(1, -1))
                    current_idx = faiss_index.ntotal - 1
                    
                    # Store metadata
                    vector_store[current_idx] = {
                        "id": profile_id,
                        "metadata": {
                            "profile_id": profile_id,
                            "email": profile.get("email"),
                            "name": profile.get("name"),
                            "skills": profile.get("skills", []),
                            "skill_domains": profile.get("skill_domains", []),
                            "education": profile.get("education", []),
                            "certifications": profile.get("certifications", []),
                            "companies": profile.get("companies", []),
                            "clients": profile.get("clients", []),
                            "experience_years": profile.get("experience_years"),
                            "location": profile.get("location"),
                        }
                    }
                    
                    # Update faiss_ids set for next iteration
                    faiss_ids.add(profile_id)
                    
                    summary["added_vectors"] += 1
                    logging.info(f"➕ Added vector for profile {profile_id} (index={current_idx})")
                    
                except Exception as e:
                    error_msg = f"Profile {profile_id}: {str(e)}"
                    summary["errors"].append(error_msg)
                    logging.warning(f"⚠️ Failed to add vector for profile {profile_id}: {e}")
                    continue
        
        # Save FAISS index and vector metadata after adding vectors
        if summary["added_vectors"] > 0:
            save_faiss_index()
            logging.info(f"💾 Saved FAISS index after adding {summary['added_vectors']} vectors")
        
        summary["checked"] = checked
        summary["success"] = True
        
        logging.info(f"✅ Repair completed: checked={checked}, added={summary['added_vectors']}, skipped={summary['skipped_existing']}, stopped={summary['stopped_after_consecutive']}")
        
        return summary
        
    except Exception as e:
        summary["success"] = False
        error_msg = f"Repair failed: {str(e)}"
        summary["errors"].append(error_msg)
        logging.error(f"❌ repair_missing_vectors failed: {e}")
        return summary


def generate_explanation(jd_text: str, resume_text: str) -> str:
    prompt = f"""
    Job Description:
    {jd_text}

    Resume Text:
    {resume_text}

    Explain in 2 sentences why this resume is a good semantic match for the job description.
    """
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "user", "content": prompt}
            ],
            max_tokens=200
        )
        explanation = (
            response.choices[0].message.content.strip()
            if response and response.choices and len(response.choices) > 0
            else ""
        )
        explanation = explanation or "Explanation not available."
        logging.warning(f"💬 Match Explanation: {explanation[:200]}...")
        return explanation
    except Exception as e:
        logging.warning(f"⚠️ Explanation generation failed: {e}")
        return "Explanation not available."


