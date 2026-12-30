import { describe, expect, it } from "vitest";
import {
  classifyDatabaseError,
  getRecentSystemErrors,
  recordSystemError,
  sanitizeErrorMessage,
} from "@/lib/system-health";

describe("system-health", () => {
  it("redacts connection strings and passwords from error messages", () => {
    const raw =
      "Failed connecting to postgresql://admin:SuperSecret123@localhost:5432/wpcsc_quiz password=mysecret";
    const sanitized = sanitizeErrorMessage(raw);
    expect(sanitized).not.toContain("SuperSecret123");
    expect(sanitized).not.toContain("mysecret");
    expect(sanitized).toContain("postgresql://[redacted]");
    expect(sanitized).toContain("password=[redacted]");
  });

  it("classifies ECONNREFUSED errors accurately", () => {
    const err = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
      code: "ECONNREFUSED",
    });
    const classified = classifyDatabaseError(err);
    expect(classified.code).toBe("ECONNREFUSED");
    expect(classified.title).toBe("Database server unreachable");
  });

  it("classifies authentication failures without exposing credentials", () => {
    const err = Object.assign(
      new Error(
        "Authentication failed against the database server, credentials for `USER` invalid",
      ),
      { code: "P1000" },
    );
    const classified = classifyDatabaseError(err);
    expect(classified.code).toBe("AUTH_FAILED");
    expect(classified.title).toBe("Database authentication failed");
  });

  it("classifies timeout, missing database, and schema mismatch errors", () => {
    expect(classifyDatabaseError({ code: "P1008", message: "timeout" }).code).toBe("TIMEOUT");
    expect(classifyDatabaseError(new Error('database "wpcsc_quiz_test" does not exist')).code).toBe(
      "DATABASE_NOT_FOUND",
    );
    expect(classifyDatabaseError(new Error('table "Session" does not exist')).code).toBe(
      "SCHEMA_MISMATCH",
    );
  });

  it("records sanitized runtime errors in the ring buffer", () => {
    const entry = recordSystemError(
      "auth.session",
      new Error("ECONNREFUSED postgresql://user:pass@localhost:5432/db"),
    );
    expect(entry.code).toBe("ECONNREFUSED");
    expect(entry.source).toBe("auth.session");
    expect(entry.summary).not.toContain("pass@");
    const recent = getRecentSystemErrors();
    expect(recent[0]?.id).toBe(entry.id);
  });
});
