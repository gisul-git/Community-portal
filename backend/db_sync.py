from pymongo import MongoClient
import os
from dotenv import load_dotenv
import logging

load_dotenv()

logger = logging.getLogger(__name__)

mongo_uri = os.getenv("MONGO_URI")
db_name = os.getenv("MONGO_DB_NAME", "resume_app")

connection_options = {
    "serverSelectionTimeoutMS": 30000,
    "connectTimeoutMS": 20000,
    "socketTimeoutMS": 20000,
    "retryWrites": True,
    "retryReads": True,
    "maxPoolSize": 50,
    "minPoolSize": 10,
}

def get_db_client():
    try:
        client = MongoClient(mongo_uri, **connection_options)
        return client
    except Exception as e:
        logger.error(f"❌ Failed to create MongoDB client: {e}")
        raise

def get_db():
    client = get_db_client()
    return client[db_name]

def save_trainer_profile(profile_data):
    client = None
    try:
        client = get_db_client()
        db = client[db_name]
        trainer_profiles = db["trainer_profiles"]
        
        existing_profile = trainer_profiles.find_one({"email": profile_data.get("email")})
        
        if existing_profile:
            trainer_profiles.update_one(
                {"email": profile_data.get("email")},
                {"$set": profile_data},
                upsert=False
            )
            logger.warning(f"🔄 Updated existing profile for: {profile_data.get('email')}")
        else:
            if "uploaded_at" not in profile_data:
                from datetime import datetime
                profile_data["uploaded_at"] = datetime.utcnow()
            trainer_profiles.insert_one(profile_data)
            logger.warning(f"➕ Created new profile for: {profile_data.get('email')}")
        return True
    except Exception as e:
        logger.error(f"❌ Database operation failed: {e}")
        import traceback
        logger.error(traceback.format_exc())
        return False
    finally:
        if client:
            try:
                client.close()
            except:
                pass

def get_existing_filenames():
    client = None
    try:
        client = get_db_client()
        db = client[db_name]
        trainer_profiles = db["trainer_profiles"]
        filenames = trainer_profiles.distinct("source_filename")
        return [f for f in filenames if f]
    except Exception as e:
        logger.error(f"❌ Error fetching existing filenames: {e}")
        return []
    finally:
        if client:
            try:
                client.close()
            except:
                pass

