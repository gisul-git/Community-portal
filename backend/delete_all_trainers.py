import asyncio
import sys
from db import trainer_profiles, db
from vector_store import vector_store, faiss_index

async def delete_all_trainers():
    print("=" * 80)
    print("⚠️  WARNING: This will delete ALL trainer profiles from the database!")
    print("=" * 80)
    
    count = await trainer_profiles.count_documents({})
    print(f"\n📊 Found {count} trainer profile(s) in the database.")
    
    if count == 0:
        print("✅ No trainer profiles to delete.")
        return
    
    confirmation = input("\n❓ Are you sure you want to delete ALL trainer profiles? (type 'DELETE ALL' to confirm): ")
    
    if confirmation != "DELETE ALL":
        print("❌ Deletion cancelled. Profiles were NOT deleted.")
        return
    
    print("\n🗑️  Deleting all trainer profiles...")
    
    try:
        result = await trainer_profiles.delete_many({})
        deleted_count = result.deleted_count
        print(f"✅ Successfully deleted {deleted_count} trainer profile(s).")
        
        print("\n🧹 Cleaning up vector store...")
        vector_store.clear()
        print("✅ Vector store mapping cleared.")
        
        print("\n💾 Saving empty FAISS index...")
        from vector_store import save_faiss_index
        save_faiss_index()
        print("✅ FAISS index saved (now empty).")
        
        print("\n" + "=" * 80)
        print("✅ All trainer profiles have been deleted successfully!")
        print("=" * 80)
        
    except Exception as e:
        print(f"\n❌ Error deleting trainer profiles: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    asyncio.run(delete_all_trainers())

