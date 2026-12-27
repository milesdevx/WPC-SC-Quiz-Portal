import { expect, test } from "@playwright/test";

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? "e2e-admin@test.local";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "E2eAdminPass2026";
const studentId = process.env.E2E_STUDENT_ID ?? "E2E/2026/001";
const studentPassword = process.env.E2E_STUDENT_PASSWORD ?? "E2eStudentPass2026";

test.describe("Phase 3 user management, CSV import, courses, sections, and forbidden access", () => {
  test("admin can view users, CSV import, courses, and sections pages", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(adminEmail);
    await page.getByLabel("Password", { exact: true }).fill(adminPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible();

    await page.goto("/admin/users/import");
    await expect(page.getByRole("heading", { name: "Import users (CSV)" })).toBeVisible();

    // Preview Amharic CSV row with UTF-8 BOM
    const sampleCsv =
      "\uFEFFfullName,role,studentId,employeeId,email,departmentCode\n" +
      `አበበ ሙከራ,STUDENT,E2E_AM_${Date.now()},,,ICT\n`;
    await page.getByLabel("Or paste CSV rows").fill(sampleCsv);
    await page.getByRole("button", { name: "Validate & preview" }).click();
    await expect(page.getByText("Valid: 1")).toBeVisible();
    await expect(page.getByRole("cell", { name: "አበበ ሙከራ" })).toBeVisible();

    await page.goto("/admin/courses");
    await expect(page.getByRole("heading", { name: "Courses" })).toBeVisible();

    await page.goto("/admin/sections");
    await expect(page.getByRole("heading", { name: "Sections" })).toBeVisible();
  });

  test("student is forbidden from Phase 3 admin routes", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(studentId);
    await page.getByLabel("Password", { exact: true }).fill(studentPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/student$/);

    for (const path of [
      "/admin/users",
      "/admin/users/import",
      "/admin/departments",
      "/admin/courses",
      "/admin/sections",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/forbidden$/);
    }
  });
});
