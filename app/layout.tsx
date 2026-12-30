import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const outfit = Outfit({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Liahona Academy",
  description: "Sistema escolar de Liahona Academy",
  icons: { icon: "/logo.png" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#1a38d6" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body className={outfit.className}>{children}</body>
    </html>
  );
}
