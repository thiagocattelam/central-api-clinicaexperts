import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" }, // no canto padrão, cobre o seletor de tema
};

export default config;
