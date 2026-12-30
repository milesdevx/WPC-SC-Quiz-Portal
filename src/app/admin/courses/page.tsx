import { redirect } from "next/navigation";

export default function AdminCoursesRedirect() {
  redirect("/admin/academic?tab=courses");
}
