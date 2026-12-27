import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";

const instructorEmail = process.env.E2E_INSTRUCTOR_EMAIL ?? "e2e-instructor@test.local";
const instructorPassword = process.env.E2E_INSTRUCTOR_PASSWORD ?? "E2eInstructorPass2026";
const studentId = process.env.E2E_STUDENT_ID ?? "E2E/2026/001";
const studentPassword = process.env.E2E_STUDENT_PASSWORD ?? "E2eStudentPass2026";

test.describe("Phase 4 question bank and .xlsx import", () => {
  test("instructor can preview and import questions from a real .xlsx file", async ({ page }) => {
    const uniqueStem = `E2E XLSX Question ${Date.now()}`;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Questions");
    sheet.addRow([
      "type",
      "difficulty",
      "marks",
      "topic",
      "stem",
      "optionA",
      "optionB",
      "optionC",
      "optionD",
      "correct",
      "explanation",
    ]);
    sheet.addRow([
      "SINGLE_CHOICE",
      "EASY",
      2,
      "Networking",
      uniqueStem,
      "80",
      "443",
      "22",
      "53",
      "B",
      "HTTPS defaults to port 443.",
    ]);
    const xlsxBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(instructorEmail);
    await page.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/teach$/);

    await page.goto("/teach/questions");
    await expect(page.getByRole("heading", { name: "Question bank" })).toBeVisible();

    const fileInput = page.locator('input[type="file"][accept=".csv,.xlsx"]');
    await fileInput.setInputFiles({
      name: "questions.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: xlsxBuffer,
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByText("Valid: 1")).toBeVisible();

    await page.getByRole("button", { name: "Import 1 question(s)" }).click();
    await expect(page.getByText(uniqueStem)).toBeVisible();
  });

  test("student is forbidden from /teach/questions", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(studentId);
    await page.getByLabel("Password", { exact: true }).fill(studentPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/student$/);

    await page.goto("/teach/questions");
    await expect(page).toHaveURL(/\/forbidden$/);
  });
});
