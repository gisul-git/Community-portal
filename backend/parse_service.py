import openai
import os
import json
import re
from dotenv import load_dotenv

load_dotenv()

openai_api_key = os.getenv("OPENAI_API_KEY")
if not openai_api_key or openai_api_key.startswith("sk-xxxxx") or len(openai_api_key) < 20:
    print("⚠️  WARNING: OPENAI_API_KEY is not set or appears to be a placeholder!")
    print("   Please set OPENAI_API_KEY in your .env file or environment variables.")
    print("   Get your API key from: https://platform.openai.com/account/api-keys")
    print("   Example .env file location: backend/.env or project root .env")

client = openai.OpenAI(api_key=openai_api_key)

async def parse_resume_text(text: str) -> dict:
    prompt = f"""Extract the following information from this resume text and return it as a JSON object with the following structure:
{{
    "name": "Full name of the person (only the name, no address or location details)",
    "email": "Email address",
    "phone": "Phone number if available (format: +country code and number, or just number)",
    "location": "City, State/Province, Country (e.g., 'Mangalore, Karnataka, India' or 'Bangalore, India')",
    "skills": ["skill1", "skill2", ...],
    "experience_years": number of years of experience (as a number, not text),
    "education": "Education details or array of education objects",
    "certifications": ["cert1", "cert2", ...],
    "companies": ["Company 1", "Company 2", ...],
    "current_company": "Current company name if working, or empty string",
    "clients": ["Client 1", "Client 2", ...]
}}

Extract:
- "location": City and state/province where the person is located (extract from address, contact info, or work location mentioned in resume). If location is not found or not mentioned, return empty string "".
- "companies": List of all companies/organizations the person has worked for (past and present)
- "current_company": Name of the company they are currently working at (if employed), or empty string if not specified
- "clients": List of client companies they have worked with (if mentioned in resume)

Note: All fields are optional. Always include every field in the JSON output. If information is not available, use null for scalar values (e.g., name, email, phone, location, experience_years, current_company) and empty array [] for list fields (skills, education, certifications, companies, clients).

Resume text:
{text}

Return only valid JSON, no additional text or markdown."""
    try:
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=700,
            response_format={"type": "json_object"}
        )
        raw_response = resp.choices[0].message.content
        
        txt = raw_response.strip()
        txt = re.sub(r"^```json\s*", "", txt, flags=re.MULTILINE)
        txt = re.sub(r"^```\s*", "", txt, flags=re.MULTILINE)
        txt = re.sub(r"```$", "", txt, flags=re.MULTILINE)
        txt = txt.strip()
        
        start_idx = txt.find('{')
        if start_idx != -1:
            brace_count = 0
            end_idx = start_idx
            for i in range(start_idx, len(txt)):
                if txt[i] == '{':
                    brace_count += 1
                elif txt[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end_idx = i + 1
                        break
            if end_idx > start_idx:
                txt = txt[start_idx:end_idx]
            elif start_idx != -1:
                txt = txt[start_idx:]
        
        try:
            parsed_result = json.loads(txt)
        except json.JSONDecodeError as json_err:
            txt_fixed = re.sub(r',\s*}', '}', txt)
            txt_fixed = re.sub(r',\s*]', ']', txt_fixed)
            try:
                parsed_result = json.loads(txt_fixed)
            except:
                print(f"Error parsing JSON in async function: {json_err}")
                print(f"   Attempted to parse: {txt[:200]}...")
                return {}
        
        if "name" in parsed_result and parsed_result["name"]:
            name = str(parsed_result["name"]).strip()
            address_patterns = [
                r'\s+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Circle|Cir|Court|Ct|Place|Pl|Way|Parkway|Pkwy).*',
                r'\s+\d+\s+.*',
                r'\s+(?:Bantwal|taluk|district|state|country|pin|pincode|zip).*',
                r'\s+[A-Z]{2}\s+\d{5,6}.*',
            ]
            for pattern in address_patterns:
                name = re.sub(pattern, '', name, flags=re.IGNORECASE)
            name_parts = name.split()
            if len(name_parts) > 3:
                name = ' '.join(name_parts[:3])
            parsed_result["name"] = name.strip()
        
        return parsed_result
    except Exception as e:
        print(f"Error parsing resume: {e}")
        return {}

def parse_resume_text_sync(text: str) -> dict:
    prompt = f"""Extract the following information from this resume text and return it as a JSON object with the following structure:
{{
    "name": "Full name of the person (only the name, no address or location details)",
    "email": "Email address",
    "phone": "Phone number if available (format: +country code and number, or just number)",
    "location": "City, State/Province, Country (e.g., 'Mangalore, Karnataka, India' or 'Bangalore, India')",
    "skills": ["skill1", "skill2", ...],
    "experience_years": number of years of experience (as a number, not text),
    "education": "Education details or array of education objects",
    "certifications": ["cert1", "cert2", ...],
    "companies": ["Company 1", "Company 2", ...],
    "current_company": "Current company name if working, or empty string",
    "clients": ["Client 1", "Client 2", ...]
}}

Extract:
- "location": City and state/province where the person is located (extract from address, contact info, or work location mentioned in resume). If location is not found or not mentioned, return empty string "".
- "companies": List of all companies/organizations the person has worked for (past and present)
- "current_company": Name of the company they are currently working at (if employed), or empty string if not specified
- "clients": List of client companies they have worked with (if mentioned in resume)

Note: All fields are optional. Always include every field in the JSON output. If information is not available, use null for scalar values (e.g., name, email, phone, location, experience_years, current_company) and empty array [] for list fields (skills, education, certifications, companies, clients).

Resume text:
{text}

Return only valid JSON, no additional text or markdown."""
    try:
        print("📤 Sending request to OpenAI API...")
        print(f"   Model: gpt-4o-mini")
        print(f"   Text length: {len(text)} characters")
        print(f"   Prompt length: {len(prompt)} characters")
        
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=700,
            response_format={"type": "json_object"}
        )
        
        raw_response = resp.choices[0].message.content
        print(f"📥 Received raw response from OpenAI (length: {len(raw_response)} chars):")
        print(f"   Raw response: {raw_response[:500]}...")
        
        txt = raw_response.strip()
        txt = re.sub(r"^```json\s*", "", txt, flags=re.MULTILINE)
        txt = re.sub(r"^```\s*", "", txt, flags=re.MULTILINE)
        txt = re.sub(r"```$", "", txt, flags=re.MULTILINE)
        txt = txt.strip()
        
        if not txt:
            print("❌ Error: Empty response from OpenAI")
            return {}
        
        start_idx = txt.find('{')
        if start_idx != -1:
            brace_count = 0
            end_idx = start_idx
            for i in range(start_idx, len(txt)):
                if txt[i] == '{':
                    brace_count += 1
                elif txt[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end_idx = i + 1
                        break
            if end_idx > start_idx:
                txt = txt[start_idx:end_idx]
            elif start_idx != -1:
                txt = txt[start_idx:]
        
        try:
            parsed_result = json.loads(txt)
        except json.JSONDecodeError as json_err:
            print(f"❌ JSON decode error: {json_err}")
            print(f"   Attempted to parse: {txt[:200]}...")
            txt_fixed = re.sub(r',\s*}', '}', txt)
            txt_fixed = re.sub(r',\s*]', ']', txt_fixed)
            try:
                parsed_result = json.loads(txt_fixed)
            except:
                print("❌ Could not parse JSON even after cleanup")
                return {}
        
        if "name" in parsed_result and parsed_result["name"]:
            name = str(parsed_result["name"]).strip()
            address_patterns = [
                r'\s+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Circle|Cir|Court|Ct|Place|Pl|Way|Parkway|Pkwy).*',
                r'\s+\d+\s+.*',
                r'\s+(?:Bantwal|taluk|district|state|country|pin|pincode|zip).*',
                r'\s+[A-Z]{2}\s+\d{5,6}.*',
            ]
            for pattern in address_patterns:
                name = re.sub(pattern, '', name, flags=re.IGNORECASE)
            name_parts = name.split()
            if len(name_parts) > 3:
                name = ' '.join(name_parts[:3])
            parsed_result["name"] = name.strip()
        
        print(f"✅ Successfully parsed JSON response")
        return parsed_result
    except Exception as e:
        print(f"❌ Error parsing resume: {e}")
        print(f"   Error type: {type(e).__name__}")
        import traceback
        print(f"   Traceback: {traceback.format_exc()}")
        return {}

def parse_jd_text(text: str) -> dict:
    
    prompt = f"""Extract the following information from this job description and return it as a JSON object:
{{
    "skills": ["required skill1", "required skill2", ...],
    "related_skills": {{
        "skill1": ["related skill", "synonym", ...],
        "skill2": ["related skill", ...]
    }},
    "experience_years": number of years required (as a number),
    "domain": "Industry or domain name",
    "requirements": "Key requirements summary"
}}

Job description text:
{text}

Return only valid JSON."""
    try:
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            max_tokens=800
        )
        txt = re.sub(r"```json|```", "", resp.choices[0].message.content).strip()
        parsed = json.loads(txt)
        
        skills = parsed.get("skills", [])
        related_skills_map = parsed.get("related_skills", {})
        
        expanded_skills = list(skills)
        for skill, related_list in related_skills_map.items():
            if isinstance(related_list, list):
                expanded_skills.extend(related_list)
        
        return {
            "skills": skills,
            "related_skills": related_skills_map,
            "expanded_skills": expanded_skills,
            "experience_years": parsed.get("experience_years"),
            "domain": parsed.get("domain", ""),
            "requirements": parsed.get("requirements", "")
        }
    except Exception as e:
        print(f"Error parsing JD: {e}")
        return {"skills": [], "related_skills": {}, "expanded_skills": [], "experience_years": None, "domain": "", "requirements": ""}
