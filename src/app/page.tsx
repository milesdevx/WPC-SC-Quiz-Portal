import { redirect } from "next/navigation";
import { getCurrentSession, roleHomePath } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }
  redirect(roleHomePath(session.user.role));
}
