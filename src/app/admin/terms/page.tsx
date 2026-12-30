import { redirect } from "next/navigation";

export default function AdminTermsRedirect() {
  redirect("/admin/academic?tab=terms");
}
