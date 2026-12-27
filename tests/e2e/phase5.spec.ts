import { expect, test } from "@playwright/test";

const instructorEmail = process.env.E2E_INSTRUCTOR_EMAIL ?? "e2e-instructor@test.local";
const instructorPassword = process.env.E2E_INSTRUCTOR_PASSWORD ?? "E2eInstructorPass2026";
const headEmail = process.env.E2E_HEAD_EMAIL ?? "e2e-head@test.local";
const headPassword = process.env.E2E_HEAD_PASSWORD ?? "E2eHeadPass2026";

test.describe("Phase 5 quiz workflow: create, preview, reject, edit, resubmit, approve, publish", () => {
  test("walks full approval lifecycle and locks pinned question versions on publish", async ({
    page,
  }) => {
    const title = `E2E Lifecycle Quiz ${Date.now()}`;
    const updatedTitle = `${title} (Revised)`;

    // 1. Instructor signs in and creates a draft quiz
    await page.goto("/login");
    await page.getByLabel("Student ID or email").fill(instructorEmail);
    await page.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/teach$/);

    await page.goto("/teach/quizzes/new");
    await page.getByLabel("Quiz title").fill(title);
    await page.getByLabel("Open time").fill("2026-12-01T08:00");
    await page.getByLabel("Close time").fill("2027-12-01T18:00");
    await page.getByLabel("Duration (minutes)").fill("20");

    // Pick first available question in the course
    const firstQuestionCheckbox = page
      .locator("label")
      .filter({ hasText: "SINGLE_CHOICE" })
      .first()
      .locator('input[type="checkbox"]');
    await firstQuestionCheckbox.check();

    await page.getByRole("button", { name: "Create quiz draft" }).click();
    await expect(page).toHaveURL(/\/teach\/quizzes\/[^/]+\/preview$/);
    const previewUrl = page.url();
    await expect(page.getByText("v1")).toBeVisible();

    // 2. Submit for approval
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.getByText("Quiz status updated to SUBMITTED.")).toBeVisible();

    // 3. Sign out, sign in as DEPT_HEAD, reject with comment
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel("Student ID or email").fill(headEmail);
    await page.getByLabel("Password", { exact: true }).fill(headPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/head$/);

    await page.goto("/head/approvals");
    const quizCard = page.locator("div").filter({ hasText: title }).first();
    await quizCard.locator("input").first().fill("Please revise quiz title clearly.");
    await quizCard.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("Quiz rejected and returned with your comment.")).toBeVisible();

    // 4. Instructor signs back in, edits quiz, resubmits
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByLabel("Student ID or email").fill(instructorEmail);
    await page.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/teach$/);

    await page.goto(previewUrl);
    await expect(page.getByText("Please revise quiz title clearly.")).toBeVisible();
    await page.getByRole("link", { name: "Edit quiz" }).click();
    await expect(page).toHaveURL(/\/edit$/);
    await page.getByLabel("Quiz title").fill(updatedTitle);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("heading", { name: updatedTitle })).toBeVisible();
    await page.getByRole("button", { name: "Submit for approval" }).click();
    await expect(page.getByText("Quiz status updated to SUBMITTED.")).toBeVisible();

    // 5. DEPT_HEAD approves
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByLabel("Student ID or email").fill(headEmail);
    await page.getByLabel("Password", { exact: true }).fill(headPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/head$/);
    await page.goto("/head/approvals");
    const revisedCard = page.locator("div").filter({ hasText: updatedTitle }).first();
    await revisedCard.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Quiz approved and ready to publish.")).toBeVisible();

    // 6. Instructor publishes and confirms versions locked
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByLabel("Student ID or email").fill(instructorEmail);
    await page.getByLabel("Password", { exact: true }).fill(instructorPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/teach$/);
    await page.goto(previewUrl);
    await page.getByRole("button", { name: "Publish quiz" }).click();
    await expect(page.getByText("Quiz status updated to PUBLISHED.")).toBeVisible();
    await expect(page.getByText("Versions locked")).toBeVisible();
  });
});
