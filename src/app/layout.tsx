import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Fachi · La autopsia de tu chat",
  description:
    "Sube tu chat exportado de WhatsApp y mira lo que dicen los números: quién busca a quién, cuándo cambió todo y qué patrones se repiten. Se analiza en tu teléfono, no en nuestros servidores.",
  applicationName: "Fachi",
  appleWebApp: { capable: true, title: "Fachi", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#07070a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geist.variable} ${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
