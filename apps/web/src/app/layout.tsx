import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PwaRuntime } from "@/components/Pwa";
import "./globals.css";

export const viewport: Viewport = { themeColor: "#006b70", viewportFit: "cover" };

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  applicationName: "SignaLink",
  icons: { icon: "/pwa/icon-192.png", apple: "/pwa/apple.png" },
  appleWebApp: { capable: true, title: "SignaLink", statusBarStyle: "default" },
  title: "La Voz de tus Manos | Atención accesible",
  description: "Prototipo de atención accesible con apoyo de Lengua de Señas Boliviana.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body><PwaRuntime />{children}</body>
    </html>
  );
}
