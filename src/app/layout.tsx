import type { Metadata } from "next";
import { COLLEGE_INFO } from "@/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: COLLEGE_INFO.appName,
    template: `%s | ${COLLEGE_INFO.appName}`,
  },
  description: `Official assessment and quiz portal for ${COLLEGE_INFO.fullName}.`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
