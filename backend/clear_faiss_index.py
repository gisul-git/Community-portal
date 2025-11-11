import faiss
import pickle
from pathlib import Path
from vector_store import FAISS_INDEX_PATH, VECTOR_STORE_PATH, EMBEDDING_DIMENSION

def clear_faiss_index():
    print("=" * 80)
    print("⚠️  WARNING: This will clear ALL vectors from the FAISS index!")
    print("=" * 80)
    
    if FAISS_INDEX_PATH.exists() and VECTOR_STORE_PATH.exists():
        try:
            existing_index = faiss.read_index(str(FAISS_INDEX_PATH))
            current_count = existing_index.ntotal
            with open(VECTOR_STORE_PATH, 'rb') as f:
                existing_store = pickle.load(f)
            store_count = len(existing_store)
        except Exception as e:
            print(f"⚠️  Error reading existing index: {e}")
            current_count = 0
            store_count = 0
    else:
        current_count = 0
        store_count = 0
    
    print(f"\n📊 Current FAISS index contains {current_count} vector(s).")
    print(f"📊 Current vector store mapping contains {store_count} entry/entries.")
    
    if current_count == 0 and store_count == 0:
        print("✅ FAISS index is already empty. Nothing to clear.")
        return True
    
    confirmation = input("\n❓ Are you sure you want to clear ALL vectors from the FAISS index? (type 'CLEAR ALL' to confirm): ")
    
    if confirmation != "CLEAR ALL":
        print("❌ Clear operation cancelled. FAISS index was NOT cleared.")
        return False
    
    print("\n🗑️  Clearing FAISS index and vector store...")
    
    try:
        new_index = faiss.IndexFlatIP(EMBEDDING_DIMENSION)
        new_store = {}
        
        faiss.write_index(new_index, str(FAISS_INDEX_PATH))
        with open(VECTOR_STORE_PATH, 'wb') as f:
            pickle.dump(new_store, f)
        
        print(f"✅ FAISS index cleared (now contains {new_index.ntotal} vectors)")
        print(f"✅ Vector store mapping cleared (now contains {len(new_store)} entries)")
        print("✅ Empty FAISS index saved to disk.")
        
        print("\n" + "=" * 80)
        print("✅ FAISS index has been cleared successfully!")
        print("=" * 80)
        
    except Exception as e:
        print(f"\n❌ Error clearing FAISS index: {e}")
        import traceback
        traceback.print_exc()
        return False
    
    return True

if __name__ == "__main__":
    clear_faiss_index()

