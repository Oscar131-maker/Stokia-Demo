"""Script de siembra inicial: crea los 5 roles estrictos del sistema y un usuario
administrador por defecto (si no existen). Ejecutar una sola vez por entorno:

    .\\venv\\Scripts\\python.exe -m app.seed
"""
import asyncio
import os

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.user import Role, RoleName, User


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        for role_name in RoleName:
            existing = await db.execute(select(Role).where(Role.name == role_name))
            if existing.scalar_one_or_none() is None:
                db.add(Role(name=role_name, description=f"Rol {role_name.value}"))
        await db.commit()

        result = await db.execute(select(User).where(User.username == "admin"))
        if result.scalar_one_or_none() is None:
            admin_role = (await db.execute(select(Role).where(Role.name == RoleName.ADMINISTRADOR))).scalar_one()
            admin_password = os.environ.get("STOKIA_ADMIN_PASSWORD", "ChangeMe123!")
            db.add(
                User(
                    username="admin",
                    full_name="Administrador del sistema",
                    hashed_password=hash_password(admin_password),
                    role_id=admin_role.id,
                )
            )
            await db.commit()
            print(f"Usuario 'admin' creado. Contrasena inicial: {admin_password} (cambiarla despues del primer login)")
        else:
            print("El usuario 'admin' ya existe, no se crea de nuevo.")

        print("Roles asegurados:", [r.value for r in RoleName])


if __name__ == "__main__":
    asyncio.run(seed())
