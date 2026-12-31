import type { MetadataRoute } from "next";
import { COLLEGE_INFO } from "@/lib/constants";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: COLLEGE_INFO.appName,
    short_name: COLLEGE_INFO.shortName,
    description: `Official assessment and quiz portal for ${COLLEGE_INFO.fullNameAm}.`,
    start_url: "/",
    display: "standalone",
    background_color: "#f5f8fc",
    theme_color: "#1b528c",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
