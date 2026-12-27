import "dotenv/config";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";
import { z } from "zod";
import { PrismaClient, Role, UserStatus } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to create SUPERADMIN");
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const superadminInputSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .regex(/[A-Z]/, "Password must include at least one uppercase letter")
    .regex(/[a-z]/, "Password must include at least one lowercase letter")
    .regex(/[0-9]/, "Password must include at least one number"),
});

async function promptForMissing(): Promise<{ fullName: string; email: string; password: string }> {
  const rl = createInterface({ input, output });
  try {
    const fullName = await rl.question("SUPERADMIN full name: ");
    const email = await rl.question("SUPERADMIN email: ");
    const password = await rl.question("SUPERADMIN password (min 12 chars, Aa0): ");
    return { fullName, email, password };
  } finally {
    rl.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flagMap = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    const value = args[i + 1];
    if (key?.startsWith("--") && value !== undefined) {
      flagMap.set(key.slice(2), value);
    }
  }

  const raw =
    flagMap.has("email") && flagMap.has("password") && flagMap.has("name")
      ? {
          fullName: flagMap.get("name") ?? "",
          email: flagMap.get("email") ?? "",
          password: flagMap.get("password") ?? "",
        }
      : await promptForMissing();

  const parsed = superadminInputSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("Invalid input:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const passwordHash = await argon2.hash(parsed.data.password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
  });

  if (existing) {
    console.error(`A user with email ${parsed.data.email} already exists.`);
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.create({
    data: {
      role: Role.SUPERADMIN,
      email: parsed.data.email,
      fullName: parsed.data.fullName,
      passwordHash,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "SYSTEM_SUPERADMIN_BOOTSTRAPPED",
      entityType: "User",
      entityId: user.id,
      metaJson: { email: user.email, via: "cli" },
    },
  });

  console.log(`SUPERADMIN created successfully: ${user.email} (${user.id})`);
}

main()
  .catch((error) => {
    console.error("Failed to create SUPERADMIN:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
