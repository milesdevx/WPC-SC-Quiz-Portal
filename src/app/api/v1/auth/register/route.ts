import { NextResponse } from "next/server";
import { z } from "zod";
import { Role, UserStatus } from "@/generated/prisma/client";
import { apiError, zodValidationError } from "@/lib/api-error";
import { checkCsrf } from "@/lib/auth/api-guard";
import { writeAuditLog } from "@/lib/auth/audit";
import { hashPassword, passwordSchema } from "@/lib/auth/password";
import {
  activeProgramWhere,
  getAllowedRegistrationProgramIds,
  isSelfRegistrationEnabled,
} from "@/lib/auth/settings";
import { db } from "@/lib/db";

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name").max(180),
    studentId: z.string().trim().min(3, "Enter your student ID").max(64),
    email: z
      .string()
      .trim()
      .email("Enter a valid email address")
      .toLowerCase()
      .optional()
      .or(z.literal("")),
    programId: z.string().uuid("Select an available program"),
    departmentId: z.string().uuid().optional().or(z.literal("")),
    levelId: z.string().uuid().optional().or(z.literal("")),
    termId: z.string().uuid().optional().or(z.literal("")),
    sectionId: z.string().uuid().optional().or(z.literal("")),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export async function POST(request: Request) {
  const csrfError = checkCsrf(request);
  if (csrfError) return csrfError;

  const enabled = await isSelfRegistrationEnabled();
  if (!enabled) {
    return apiError(
      403,
      "FORBIDDEN",
      "Self-registration is currently disabled. Contact your administrator.",
    );
  }

  const allowedProgramIds = await getAllowedRegistrationProgramIds();
  if (allowedProgramIds.length === 0) {
    return apiError(
      403,
      "FORBIDDEN",
      "No active programs are available. Please configure programs in Academic Management.",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "BAD_REQUEST", "Invalid JSON request body.");
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return zodValidationError(parsed.error, "Check your registration details.");
  }

  const cleanEmail = parsed.data.email ? parsed.data.email.toLowerCase() : null;
  const studentId = parsed.data.studentId.trim();

  if (!allowedProgramIds.includes(parsed.data.programId)) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected program is not available for student registration.",
      {
        programId: ["Select an authorized active program."],
      },
    );
  }

  const program = await db.program.findFirst({
    where: {
      id: parsed.data.programId,
      ...activeProgramWhere(),
    },
    select: {
      id: true,
      name: true,
      campusId: true,
      divisionId: true,
      departmentId: true,
      levels: {
        where: { archivedAt: null },
        select: { id: true },
      },
    },
  });
  if (!program) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected program is not available for student registration.",
      {
        programId: ["Select an authorized active program."],
      },
    );
  }

  if (parsed.data.departmentId && parsed.data.departmentId !== program.departmentId) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected department does not match the selected program.",
      {
        departmentId: ["Department must match the selected program."],
      },
    );
  }

  const requestedLevelId = parsed.data.levelId || null;
  if (program.levels.length > 0 && !requestedLevelId) {
    return apiError(400, "VALIDATION_ERROR", "Select a year or level for your program.", {
      levelId: ["Select a valid year or level."],
    });
  }
  if (requestedLevelId && !program.levels.some((l) => l.id === requestedLevelId)) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Selected year or level does not belong to the selected program.",
      {
        levelId: ["Select a valid year or level for this program."],
      },
    );
  }

  const requestedTermId = parsed.data.termId || null;
  if (requestedTermId) {
    const term = await db.term.findFirst({
      where: { id: requestedTermId, archivedAt: null },
      select: { id: true, campusId: true, divisionId: true },
    });
    if (!term) {
      return apiError(400, "VALIDATION_ERROR", "Selected term was not found.", {
        termId: ["Select a valid term."],
      });
    }
    const campusMismatch = term.campusId && program.campusId && term.campusId !== program.campusId;
    const divisionMismatch =
      term.divisionId && program.divisionId && term.divisionId !== program.divisionId;
    if (campusMismatch || divisionMismatch) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected term is not available for the selected program.",
        {
          termId: ["Select a term matching the selected program."],
        },
      );
    }
  }

  const requestedSectionId = parsed.data.sectionId || null;
  if (requestedSectionId) {
    const section = await db.section.findFirst({
      where: {
        id: requestedSectionId,
        archivedAt: null,
        course: {
          archivedAt: null,
          programId: program.id,
        },
        term: {
          archivedAt: null,
        },
      },
      select: {
        id: true,
        termId: true,
        levelId: true,
        capacity: true,
        _count: { select: { enrollments: true } },
      },
    });
    if (!section) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected section is not available for the selected program.",
        {
          sectionId: ["Select a valid section for this program."],
        },
      );
    }
    if (requestedTermId && section.termId !== requestedTermId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected section does not belong to the selected term.",
        {
          sectionId: ["Select a section matching the chosen term."],
        },
      );
    }
    if (requestedLevelId && section.levelId && section.levelId !== requestedLevelId) {
      return apiError(
        400,
        "VALIDATION_ERROR",
        "Selected section does not match the selected year or level.",
        {
          sectionId: ["Select a section matching the chosen year or level."],
        },
      );
    }
    if (section.capacity !== null && section._count.enrollments >= section.capacity) {
      return apiError(409, "CONFLICT", "The selected section is full.");
    }
  }

  const existing = await db.user.findFirst({
    where: {
      OR: [
        { studentId: { equals: studentId, mode: "insensitive" } },
        ...(cleanEmail ? [{ email: cleanEmail }] : []),
      ],
    },
    select: { studentId: true, email: true },
  });

  if (existing) {
    return apiError(409, "CONFLICT", "An account with this student ID or email already exists.");
  }

  const passwordHash = await hashPassword(parsed.data.password);

  const user = await db.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        role: Role.STUDENT,
        status: UserStatus.PENDING_APPROVAL,
        fullName: parsed.data.fullName,
        studentId,
        email: cleanEmail,
        campusId: program.campusId,
        divisionId: program.divisionId,
        departmentId: program.departmentId,
        programId: program.id,
        levelId: requestedLevelId,
        passwordHash,
        mustChangePassword: false,
      },
      select: { id: true, studentId: true, fullName: true, status: true },
    });

    if (requestedSectionId) {
      await tx.enrollment.create({
        data: {
          studentId: created.id,
          sectionId: requestedSectionId,
        },
      });
    }

    return created;
  });

  await writeAuditLog({
    actorId: user.id,
    action: "AUTH_STUDENT_REGISTERED",
    entityType: "User",
    entityId: user.id,
    metaJson: {
      studentId: user.studentId,
      status: user.status,
      programId: program.id,
      programName: program.name,
      campusId: program.campusId,
      divisionId: program.divisionId,
      departmentId: program.departmentId,
      levelId: requestedLevelId,
      termId: requestedTermId,
      sectionId: requestedSectionId,
    },
    request,
  });

  return NextResponse.json(
    {
      user,
      message: "Registration submitted. An administrator must approve your account before login.",
    },
    { status: 201 },
  );
}
