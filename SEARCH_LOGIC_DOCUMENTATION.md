# Search Logic Documentation

## Overview

The search system implements a **Hybrid Search Pipeline** that combines:
1. **MongoDB** - For structured data filtering (skills, location, domains)
2. **FAISS (Facebook AI Similarity Search)** - For semantic vector search
3. **OpenAI Embeddings** - For generating semantic representations
4. **AI-powered Skill Expansion** - For intelligent query expansion
5. **Multi-stage Scoring** - For ranking results by relevance

---

## Search Endpoints

### 1. `/admin/search_by_text` (POST)
**Purpose**: Text-based search with streaming results

**Input**:
```json
{
  "query": "python developer",
  "location": "New York",
  "top_k": 10,
  "skill_domain": "web development"
}
```

**Output**: Streaming JSON responses with progressive results

### 2. `/admin/search_by_jd` (POST)
**Purpose**: Job Description-based search

**Input**:
```json
{
  "jd_text": "Full job description text...",
  "location": "New York",
  "top_k": 10
}
```

**Output**: Complete results with parsed JD information

### 3. `/customer/search_by_text` (POST)
**Purpose**: Customer-facing text search (same logic as admin)

### 4. `/customer/search_by_jd` (POST)
**Purpose**: Customer-facing JD search (same logic as admin)

---

## Complete Search Pipeline Flow

### Phase 1: Query Processing & Skill Extraction

#### Step 1.1: Extract Skills from Query
**Function**: `extract_skills_from_query(query: str)`

**Location**: `backend/api/main.py` (lines 887-923) and `backend/services/vector_store.py` (lines 237-317)

**How it works**:
1. Splits query by commas and spaces
2. Handles special patterns like "UI/UX", "C++", "ASP.NET"
3. Normalizes skills (lowercase, trim)
4. Validates skills against actual resume skills in database
5. Filters out job roles (developer, engineer, etc.) and generic terms

**Example**:
- Input: `"python developer"` → Output: `["python"]`
- Input: `"networking training"` → Output: `["networking"]`
- Input: `"cloud data engineer"` → Output: `["cloud"]`

**Caching**: 24-hour TTL cache to avoid repeated LLM calls

---

#### Step 1.2: Expand Skills Using AI
**Function**: `expand_skills(skills: List[str], min_terms: int = 10, max_terms: 15)`

**Location**: `backend/services/vector_store.py` (lines 319-434)

**How it works**:
1. Uses GPT-4o-mini to generate related technical skills
2. **CRITICAL**: All expanded skills are validated against actual resume skills
3. Removes any expanded skill that doesn't exist in any resume
4. Returns 10-15 validated related skills

**AI Prompt Strategy**:
- Focuses on technical skills, tools, frameworks only
- Excludes job roles and generic terms
- Returns skills commonly used together

**Example**:
- Input: `["python"]` 
- Output: `["python", "django", "flask", "numpy", "pandas", "tensorflow", "pytorch", "scikit-learn", "ai", "ml", "machine learning", "data science"]`

**Caching**: Expansion results cached for 3 days

---

#### Step 1.3: Identify Mandatory Skill
**Function**: `normalize_keyword_to_single_word(query: str)`

**How it works**:
- Extracts the primary skill keyword from query
- Normalizes to a single meaningful word
- Used for MongoDB pre-filtering

**Example**: `"python developer"` → `"python"`

---

### Phase 2: MongoDB Pre-Filtering

#### Step 2.1: Generate Skill Variations
**Function**: `generate_skill_variations(skill: str)`

**Location**: `backend/api/main.py` (lines 58-202)

**How it works**:
1. Matches against actual resume skills to find all format variations
2. Generates format variations:
   - Spaces: `"data warehousing"` → `["datawarehousing", "data-warehousing", "data_warehousing"]`
   - Hyphens: `"data-warehousing"` → `["data warehousing", "datawarehousing"]`
   - Case variations: lowercase, capitalize, title case
3. Handles substring matching (e.g., "cloud" matches "cloud computing")

**Example**:
- Input: `"data warehousing"`
- Output: `["data warehousing", "datawarehousing", "data-warehousing", "data_warehousing", ...]`

**Caching**: 24-hour cache per skill

---

#### Step 2.2: MongoDB Mandatory Skill Filter
**Function**: `fetch_mandatory_skill_filter()`

**Location**: `backend/api/main.py` (lines 1235-1331)

**How it works**:
1. Gets all skill variations using `generate_skill_variations()`
2. Builds MongoDB query with:
   - Exact matches: `{"skills": {"$in": variations}}`
   - Regex pattern matching for substring matches:
     - Short skills (3-7 chars): Word boundary regex `\bcloud\b|^cloud\w|cloud\s`
     - Long skills (>7 chars): Flexible spacing regex `data[\\s\\-_]*warehousing`
3. Searches both `skills` and `skill_domains` arrays
4. Returns set of `profile_id`s matching the mandatory skill

**MongoDB Query Example**:
```javascript
{
  "$or": [
    {"skills": {"$in": ["python", "python3", "Python", ...]}},
    {"skill_domains": {"$in": ["python", "python3", ...]}},
    {"skills": {"$regex": "\\bpython\\b|^python\\w|python\\s", "$options": "i"}},
    {"skill_domains": {"$regex": "\\bpython\\b|^python\\w|python\\s", "$options": "i"}}
  ]
}
```

**Note**: This is a **preference filter**, not a hard requirement. Vector search still runs even if no MongoDB matches.

---

#### Step 2.3: Optional Filters (Location, Domain)
**Functions**: `fetch_location_filter()`, `fetch_domain_filter()`

**Location**: `backend/api/main.py` (lines 1198-1233)

**How it works**:
- **Location Filter**: Case-insensitive regex match on `location` field
- **Domain Filter**: Case-insensitive regex match on `skill_domains` array

**Query Examples**:
```javascript
// Location filter
{"location": {"$regex": "new york", "$options": "i"}}

// Domain filter
{"skill_domains": {"$regex": "web development", "$options": "i"}}
```

---

#### Step 2.4: Combine Filters
**Location**: `backend/api/main.py` (lines 1349-1385)

**Strategy**:
1. Start with mandatory skill filter IDs (if available)
2. Apply location filter:
   - If intersection ≥ 10 results: Use intersection
   - Otherwise: Use union (to avoid over-filtering)
3. Apply domain filter with same logic
4. If no mandatory skill matches but location/domain exists: Use location/domain filters

**Result**: `combined_filter_ids` (Set[str] or None)

---

### Phase 3: FAISS Semantic Vector Search

#### Step 3.1: Generate Query Embedding
**Function**: `query_vector()` → calls `generate_single_embedding()`

**Location**: `backend/services/vector_store.py` (lines 1068-1156, 1159-1176)

**How it works**:
1. Combines all expanded skills into a single query string
2. Generates embedding using OpenAI `text-embedding-3-small` model (1536 dimensions)
3. Normalizes vector to unit length (for cosine similarity)
4. **Caching**: Embeddings cached for 7 days

**Example**:
- Expanded skills: `["python", "django", "flask", "numpy", "pandas", ...]`
- Combined query: `"django flask numpy pandas python tensorflow ..."`
- Embedding: 1536-dimensional normalized vector

---

#### Step 3.2: FAISS Index Search
**Function**: `perform_faiss_search()`

**Location**: `backend/services/vector_store.py` (lines 922-1065)

**FAISS Index Types**:
- **IndexFlatIP** (Inner Product): Exact search for small datasets (<1000 vectors)
- **IndexHNSWFlat** (Hierarchical Navigable Small World): Approximate search for large datasets (>1000 vectors)
  - Much faster (10-100x) for large datasets
  - Parameters:
    - `M = 32`: Number of connections per node
    - `efConstruction = 200`: Construction quality
    - `efSearch = 50`: Search quality (increased to 100-200 when filtering)

**Search Process**:
1. If `filter_ids` provided: Search size = `min(len(filter_ids), max(top_k * 3, 200))`
2. If no filter: Search size = `max(top_k * 3, 150)`
3. Performs vector similarity search (cosine similarity via inner product)
4. Returns top candidates sorted by similarity (highest first)

---

### Phase 4: Enhanced Scoring Algorithm

**Function**: `perform_faiss_search()` - Scoring logic

**Location**: `backend/services/vector_store.py` (lines 991-1044)

#### Score Components:

1. **Base Score** (0-100):
   ```python
   base_score = similarity * 100.0  # similarity is cosine similarity (0-1)
   ```

2. **Base Score Boost** (+0-20):
   ```python
   if similarity > 0.3:
       base_score_boost = min(20.0, (similarity - 0.3) * 50.0)
   ```

3. **Skill Overlap Bonus** (+0-50):
   ```python
   overlap_ratio = matched_expanded_skills / total_expanded_skills
   overlap_bonus = overlap_ratio * 50.0
   ```
   - Matches expanded skills against profile skills and skill_domains
   - Example: 8/10 expanded skills match → +40 points

4. **Mandatory Skill Bonus** (+20):
   ```python
   if mandatory_skill in profile_skills:
       mandatory_bonus = 20.0
   ```

5. **Experience Boost** (+0-10):
   ```python
   experience_boost = min(10.0, experience_years * 1.0)
   ```
   - 10 years experience → +10 points
   - 5 years experience → +5 points

6. **Final Score Calculation**:
   ```python
   final_score = min(100.0, 
                     base_score + 
                     base_score_boost + 
                     overlap_bonus + 
                     mandatory_bonus + 
                     experience_boost)
   ```

**Example Scoring**:
- Profile has 80% similarity (0.8) → base_score = 80
- Decent similarity boost → +15
- 8/10 expanded skills match → +40
- Has mandatory skill "python" → +20
- 10 years experience → +10
- **Total**: 165 → clamped to **100** (perfect match)

---

### Phase 5: Post-Processing & Filtering

#### Step 5.1: MongoDB Profile Enrichment
**Location**: `backend/api/main.py` (lines 1430-1442)

**Process**:
1. Extracts `profile_id`s from FAISS results
2. Builds MongoDB query: `{"profile_id": {"$in": matched_ids}}`
3. Adds location/domain filters if provided
4. Fetches full profile data in one optimized query

**Projection** (only needed fields):
```python
{
  "_id": 0, "profile_id": 1, "name": 1, "email": 1, "phone": 1,
  "location": 1, "skills": 1, "skill_domains": 1, "experience_years": 1,
  "education": 1, "certifications": 1, "companies": 1,
  "current_company": 1, "clients": 1, "raw_text": 1
}
```

---

#### Step 5.2: Mandatory Skill Verification
**Function**: `has_exact_skill_match(profile, skill)`

**Location**: `backend/api/main.py` (lines 1448-1518)

**Purpose**: Final safety check to ensure profile has mandatory skill

**Matching Logic**:
1. Normalizes skills (removes spaces, hyphens, underscores)
2. Exact normalized match
3. Substring matching:
   - Short skill in longer skill (e.g., "cloud" in "cloudcomputing")
   - Longer skill contains shorter skill (e.g., "cloud computing" contains "cloud")
4. Word boundary matching to avoid false positives (e.g., "net" doesn't match "networking")

**If profile doesn't have mandatory skill**: Filtered out (not returned)

---

#### Step 5.3: Additional Skill Overlap Boost (JD Search)
**Function**: `calculate_skill_overlap_boost(query_skills, profile_skills)`

**Location**: `backend/api/main.py` (lines 926-1151)

**Used in**: JD search endpoint to boost profiles with matching skills

**Scoring**:
- 100% match (all skills) → +50 points
- 85%+ match → +30 points
- 70%+ match → +20 points
- 50%+ match → +10 points
- <50% match → +0 points (but semantic relationships may add +5-15)

**Semantic Matching** (optional, for performance):
- Only runs if overlap < 50% and few skills
- Uses embeddings to find semantic relationships (e.g., "python" ↔ "AI/ML")
- Similarity > 0.75 required for semantic match
- Adds +8-15 bonus points

---

### Phase 6: Result Sorting & Streaming

#### Step 6.1: Sort Results
**Location**: `backend/api/main.py` (lines 1595-1598)

**Sort Criteria**:
1. **Primary**: `match_percentage` (highest first)
2. **Secondary**: `experience_years` (highest first)

```python
all_matches.sort(key=lambda x: (
    x.get("match_percentage", 0) or 0,  # Primary
    x.get("experience_years", 0) or 0   # Secondary
), reverse=True)
```

---

#### Step 6.2: Streaming Results
**Location**: `backend/api/main.py` (lines 1600-1635)

**Strategy**:
1. Separate perfect matches (100%) from others
2. Stream 100% matches immediately (already sorted)
3. Stream other matches progressively with small delays
4. Send final completion message with all matches

**Stream Format**:
```json
// Perfect match batch
{"type": "matches", "matches": [...], "is_perfect": true}

// Individual match
{"type": "match", "match": {...}, "is_perfect": false}

// Completion
{"type": "complete", "total_matches": 25, "matches": [...], "search_time_ms": 234.5}
```

---

## Key Components & Technologies

### 1. MongoDB (Structured Data)
- **Collections**: `trainer_profiles`
- **Indexes**: Recommended indexes on `profile_id`, `skills`, `skill_domains`, `location`
- **Queries**: 
  - Exact matches: `{"skills": {"$in": [...]}}`
  - Regex patterns: `{"skills": {"$regex": "...", "$options": "i"}}`
  - Projections for performance optimization

---

### 2. FAISS (Vector Search)
- **Model**: `text-embedding-3-small` (1536 dimensions)
- **Index Types**:
  - `IndexFlatIP`: Exact search, O(n) complexity
  - `IndexHNSWFlat`: Approximate search, O(log n) complexity
- **Distance Metric**: Cosine similarity (via inner product on normalized vectors)
- **Persistence**: Index saved to `backend/data/faiss_index.bin`
- **Vector Store**: Metadata saved to `backend/data/vector_store.pkl`

---

### 3. OpenAI Embeddings
- **Model**: `text-embedding-3-small`
- **Dimension**: 1536
- **Usage**:
  - Query embeddings (with expansion)
  - Profile embeddings (composite text from resume)
  - Semantic skill matching
- **Caching**: 
  - Embeddings: 7-day TTL
  - Expansions: 3-day TTL
  - Skill extractions: 24-hour TTL

---

### 4. Composite Text Building
**Function**: `build_resume_composite_text(raw_text, metadata)`

**Location**: `backend/services/vector_store.py` (lines 563-649)

**Format**:
```
Skills: skill1, skill2, skill3
Companies: company1, company2
Clients: client1, client2
Education: Degree: BS, Institution: MIT, Duration: 2010-2014
Certifications: cert1, cert2
Current company: company_name
Location: city, state
Experience years: 10
[raw resume text]
```

This composite text is embedded to create the profile vector.

---

## Caching Strategy

### 1. Embedding Cache
- **TTL**: 7 days
- **Key**: SHA256 hash of text
- **Purpose**: Avoid regenerating embeddings for same queries
- **Size Limit**: 500 entries (LRU eviction)

### 2. Expansion Cache
- **TTL**: 3 days
- **Key**: SHA256 hash of query
- **Purpose**: Cache AI-generated skill expansions
- **Size Limit**: Auto-cleanup when > 1000 entries

### 3. Skill Extraction Cache
- **TTL**: 24 hours
- **Key**: SHA256 hash of query
- **Purpose**: Cache skill extraction results
- **Size Limit**: Auto-cleanup when > 1000 entries

### 4. Skill Variations Cache
- **TTL**: 24 hours
- **Key**: Skill name (lowercase)
- **Purpose**: Cache skill variation generation
- **Size Limit**: Keep last 1000 entries

### 5. JD Search Cache
- **TTL**: 7 days
- **Storage**: MongoDB collection `jd_search_cache`
- **Key**: SHA256 hash of (jd_text + location + top_k)
- **Purpose**: Cache complete JD search results

### 6. Resume Skills Cache
- **TTL**: 1 hour
- **Purpose**: Cache all unique skills from all resumes
- **Usage**: Used for skill validation and variation generation

---

## Performance Optimizations

### 1. Parallel Queries
- Location and domain filters fetched in parallel using `asyncio.gather()`

### 2. MongoDB Projections
- Only fetch needed fields to reduce data transfer

### 3. Adaptive Search Size
- Adjusts FAISS search size based on filter size
- Smaller filters → smaller search sizes

### 4. Streaming Results
- Stream 100% matches immediately
- Progressive rendering for other matches

### 5. Index Optimization
- Uses HNSW for large datasets (much faster)
- Falls back to FlatIP for small datasets

### 6. Batch Embeddings
- `generate_embeddings_batch()` generates multiple embeddings in one API call
- Only generates embeddings for cache misses

---

## Search Result Structure

```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "profile_id": "profile_123",
  "phone": "+1234567890",
  "location": "New York, NY",
  "skills": ["python", "django", "flask", "numpy", "pandas"],
  "skill_domains": ["web development", "data science"],
  "experience_years": 10,
  "education": [...],
  "certifications": [...],
  "companies": [...],
  "current_company": "Tech Corp",
  "clients": [...],
  "score": 95.5,
  "match_percentage": 96,
  "raw_text": "Full resume text..."
}
```

---

## Special Cases & Edge Cases

### 1. No Query (Location/Domain Only)
- Skips FAISS search
- Returns all profiles matching location/domain filters
- All results have 100% match_percentage

### 2. No MongoDB Matches for Mandatory Skill
- Still runs FAISS search on all profiles
- Mandatory skill used for boosting, not blocking

### 3. Filter Too Narrow (< 10 results)
- Uses union instead of intersection to avoid over-filtering

### 4. Profile Missing Mandatory Skill
- Filtered out in post-processing
- Even if FAISS returns it with high score

### 5. Empty FAISS Index
- Returns empty results
- Logs warning

### 6. Skill Not in Database
- Uses format variations only
- May still find matches via regex

---

## Error Handling

### 1. OpenAI API Errors
- Falls back to original query if expansion fails
- Logs warning but continues search

### 2. FAISS Index Errors
- Returns empty results if index is corrupted
- Logs error

### 3. MongoDB Errors
- Returns empty results
- Logs error with details

### 4. Embedding Generation Errors
- Uses zero vector as fallback
- Logs error

---

## Monitoring & Logging

### Key Log Messages:
- `🔍 HYBRID SEARCH: Starting search for '{query}'` - Search start
- `📋 STEP 1 - Extracted skills: [...]` - Skill extraction
- `🧩 STEP 2 - Expanded skills: [...]` - Skill expansion
- `🔒 STEP 3 - Mandatory skill: '...'` - Mandatory skill identified
- `🔍 MongoDB found X profiles with EXACT mandatory skill` - MongoDB filter results
- `✅ STEP 7 - FAISS search returned X results` - FAISS results
- `⏱️ Admin search completed in Xms - Y results` - Search completion

### Debug Logging:
- Detailed skill matching logs
- Score calculation breakdowns
- Filter application logs

---

## Future Enhancements

1. **Query Understanding**: Better extraction of intent from natural language queries
2. **Multi-lingual Support**: Support for non-English queries
3. **Learning from User Feedback**: Improve scoring based on user interactions
4. **Advanced Filters**: Date ranges, salary ranges, etc.
5. **Result Explanation**: AI-generated explanations for why profiles match
6. **Personalization**: User-specific result ranking

---

## Summary

The search system uses a sophisticated hybrid approach combining:
- **Keyword matching** (MongoDB) for fast filtering
- **Semantic search** (FAISS) for relevance ranking
- **AI-powered expansion** for better query understanding
- **Multi-factor scoring** for accurate ranking
- **Comprehensive caching** for performance
- **Streaming results** for responsive UX

This ensures both **accuracy** (semantic understanding) and **performance** (fast response times) in finding the most relevant trainer profiles.

