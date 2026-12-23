import { PrismaClient } from "@prisma/client";
import { hashPassword } from "./auth.ts";

// Create a private demo administrator only when the operator supplies a password.
const password = process.env.DEMO_ADMIN_PASSWORD;
if (password) {
  if (password.length < 16 || password.length > 128) throw new Error("Invalid demo password length");
  const db = new PrismaClient();
  try {
    const email = "admin@nutrilens.test";
    const existing = await db.login.findUnique({ where: { email } });
    if (existing && existing.role !== "ADMIN") throw new Error("Admin address already in use");
    if (!existing)
      await db.login.create({
        data: {
          email,
          passwordHash: await hashPassword(password),
          role: "ADMIN",
          profile: { create: { name: "Demo Admin" } },
        },
      });
  } finally {
    await db.$disconnect();
  }
}
