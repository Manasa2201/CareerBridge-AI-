from models import Student

print("✅ Student model imported successfully!")

print("\nStudent table name:", Student.__tablename__)

print("\nColumns:")
for column in Student.__table__.columns:
    print(f"- {column.name}")