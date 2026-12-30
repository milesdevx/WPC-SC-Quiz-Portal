import { redirect } from "next/navigation";

export default function AdminProgramsRedirect() {
  redirect("/admin/academic?tab=programs");
}
