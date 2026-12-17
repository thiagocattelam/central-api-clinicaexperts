import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const fonte = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Central da API · Clínica Experts",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content", // o teclado do celular não cobre o campo
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a2122" },
  ],
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={fonte.className}>
      <body>{children}</body>
    </html>
  );
}
