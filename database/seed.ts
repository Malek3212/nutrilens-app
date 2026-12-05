import { PrismaClient, type Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]", "db"]);

if (
  process.env.NUTRILENS_ALLOW_DEMO_SEED !== "1" ||
  process.env.NODE_ENV === "production" ||
  !localHosts.has(databaseUrl.hostname)
) {
  throw new Error("Demo seeding requires a local database and NUTRILENS_ALLOW_DEMO_SEED=1.");
}

const prisma = new PrismaClient();
const demoAccounts = [
  {
    email: "admin@nutrilens.test",
    name: "Demo Administrator",
    password: "NutriLensAdmin123!",
    role: "ADMIN",
  },
  {
    email: "user@nutrilens.test",
    name: "Demo User",
    password: "NutriLensUser123!",
    role: "USER",
  },
] satisfies { email: string; name: string; password: string; role: Role }[];

async function seed() {
  await prisma.$transaction(async (tx) => {
    for (const account of demoAccounts) {
      const existing = await tx.login.findUnique({ where: { email: account.email } });
      if (existing) continue;

      const salt = randomBytes(16).toString("hex");
      const hash = scryptSync(account.password, salt, 64).toString("hex");
      const profile = await tx.userProfile.create({
        data: {
          name: account.name,
          login: {
            create: { email: account.email, role: account.role, passwordHash: `${salt}:${hash}` },
          },
        },
      });

      if (account.role === "USER") {
        const loggedAt = new Date();
        await tx.meal.create({
          data: {
            userId: profile.id,
            name: "Chicken and Rice",
            calories: 525,
            protein: 66,
            carbs: 43,
            fat: 8,
            loggedAt,
          },
        });
        await tx.streak.create({
          data: { userId: profile.id, current: 1, longest: 1, lastLogDate: loggedAt },
        });
      }
    }
  });
  console.log("NutriLens demo accounts are ready.");
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
