"""
Script to create an admin user in the database.
Usage: python create_admin.py <email> <password> <name>
"""
import asyncio
import sys
import bcrypt
from datetime import datetime
from db import admin_users
from auth import hash_password

async def create_admin(email: str, password: str, name: str = "Admin"):
    """Create an admin user in the admin_users collection"""
    # Check if admin already exists
    existing = await admin_users.find_one({"email": email})
    if existing:
        print(f"❌ Admin with email {email} already exists!")
        response = input("   Do you want to update this admin's password? (y/n): ")
        if response.lower() == 'y':
            hashed = hash_password(password)
            await admin_users.update_one(
                {"email": email},
                {"$set": {
                    "password": hashed,
                    "name": name,
                    "updated_at": datetime.utcnow()
                }}
            )
            print(f"✅ Updated admin {email} with new password!")
            return
        else:
            print("   Cancelled.")
            return
    
    # Validate password length
    if len(password.encode('utf-8')) > 72:
        print("❌ Password too long (max 72 bytes)")
        return
    
    # Create admin user
    hashed = hash_password(password)
    await admin_users.insert_one({
        "email": email,
        "password": hashed,
        "name": name,
        "created_at": datetime.utcnow()
    })
    print(f"✅ Admin user created successfully!")
    print(f"   Email: {email}")
    print(f"   Name: {name}")

async def main():
    if len(sys.argv) < 3:
        print("Usage: python create_admin.py <email> <password> [name]")
        print("\nExample:")
        print("  python create_admin.py admin@example.com admin123")
        print("  python create_admin.py admin@example.com admin123 'Admin User'")
        sys.exit(1)
    
    email = sys.argv[1]
    password = sys.argv[2]
    name = sys.argv[3] if len(sys.argv) > 3 else "Admin"
    
    await create_admin(email, password, name)

if __name__ == "__main__":
    asyncio.run(main())


