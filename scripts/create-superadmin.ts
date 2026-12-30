import "dotenv/config";
import { stdin as input, stdout as output } from "node:process";
import { createInterface } from "node:readline/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";
import { z } from "zod";
import { PrismaClient, Role, UserStatus } from "../src/generated/prisma/client";
import { ARGON2_OPTIONS, MIN_PASSWORD_LENGTH } from "../src/lib/auth/password";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to create SUPERADMIN");
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const superadminInputSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
    username: z.string().trim().max(64).optional().or(z.literal("")),
    email: z
      .string()
      .trim()
      .email("Enter a valid email address")
      .toLowerCase()
      .optional()
      .or(z.literal("")),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`),
  })
  .refine((data) => Boolean(data.username || data.email), {
    path: ["username"],
    message: "Provide at least a username or email",
  });

async function promptForMissing(): Promise<{
  fullName: string;
  username: string;
  email: string;
  password: string;
}> {
  const rl = createInterface({ input, output });
  try {
    const fullName = await rl.question("SUPERADMIN full name: ");
    const username = await rl.question("SUPERADMIN username (optional if email provided): ");
    const email = await rl.question("SUPERADMIN email (optional): ");
    const password = await rl.question(`SUPERADMIN password (min ${MIN_PASSWORD_LENGTH} chars): `);
    return { fullName, username, email, password };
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
    flagMap.has("name") &&
    flagMap.has("password") &&
    (flagMap.has("username") || flagMap.has("email"))
      ? {
          fullName: flagMap.get("name") ?? "",
          username: flagMap.get("username") ?? "",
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

  const username = parsed.data.username || null;
  const email = parsed.data.email || null;

  if (username) {
    const existingByUsername = await prisma.user.findUnique({ where: { username } });
    if (existingByUsername) {
      console.error(`A user with username "${username}" already exists.`);
      process.exitCode = 1;
      return;
    }
  }

  if (email) {
    const existingByEmail = await prisma.user.findUnique({ where: { email } });
    if (existingByEmail) {
      console.error(`A user with email "${email}" already exists.`);
      process.exitCode = 1;
      return;
    }
  }

  const passwordHash = await argon2.hash(parsed.data.password, ARGON2_OPTIONS);

  const user = await prisma.user.create({
    data: {
      role: Role.SUPERADMIN,
      username,
      email,
      fullName: parsed.data.fullName,
      passwordHash,
      status: UserStatus.ACTIVE,
      hasGlobalAccess: true,
      mustChangePassword: false,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "SYSTEM_SUPERADMIN_BOOTSTRAPPED",
      entityType: "User",
      entityId: user.id,
      metaJson: { username: user.username, email: user.email, via: "cli" },
    },
  });

  const label = user.username ?? user.email ?? user.id;
  console.log(`SUPERADMIN created successfully: ${label} (${user.id})`);
}

main()
  .catch((error) => {
    console.error("Failed to create SUPERADMIN:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
