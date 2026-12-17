import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { COOKIE_TEMA, COR_DA_BARRA, lerTema } from "../lib/tema.ts";
import "./globals.css";

const fonte = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Central da API · Clínica Experts",
  robots: { index: false, follow: false },
};

const temaAtual = async () => lerTema((await cookies()).get(COOKIE_TEMA)?.value);

export async function generateViewport(): Promise<Viewport> {
  const tema = await temaAtual();
  // As duas sempre existem, para o SeletorTema só trocar as cores.
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    interactiveWidget: "resizes-content", // o teclado do celular não cobre o campo
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: COR_DA_BARRA[tema === "sistema" ? "claro" : tema] },
      { media: "(prefers-color-scheme: dark)", color: COR_DA_BARRA[tema === "sistema" ? "escuro" : tema] },
    ],
  };
}

export default async function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-tema={await temaAtual()} className={fonte.className}>
      <body>{children}</body>
    </html>
  );
}
