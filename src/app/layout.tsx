import type { Metadata } from "next";
import { COLLEGE_INFO } from "@/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: COLLEGE_INFO.appName,
    template: `%s | ${COLLEGE_INFO.appName}`,
  },
  description: `Official assessment and quiz portal for ${COLLEGE_INFO.fullNameAm}.`,
  applicationName: COLLEGE_INFO.appName,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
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
