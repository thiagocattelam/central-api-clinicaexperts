import type { NextConfig } from "next";

const CABECALHOS = [
  // Não limita scripts: o Next usa scripts embutidos, e isso exigiria um nonce por requisição.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
];

const config: NextConfig = {
  poweredByHeader: false,
  headers: () => [{ source: "/:path*", headers: CABECALHOS }],
  devIndicators: { position: "bottom-right" }, // no canto padrão, cobre o seletor de tema
};

export default config;
