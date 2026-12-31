import type { Metadata, Viewport } from "next";
import { Geist_Mono, Host_Grotesk } from "next/font/google";
import { LAYOUT_SCRIPT } from "@/lib/layout";
import { MODE_SCRIPT } from "@/lib/mode";
import "./globals.css";

const sans = Host_Grotesk({ variable: "--font-host-grotesk", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "OrthoIntake",
  description: "A FHIR-powered clinical intake application for orthopedic workflows.",
};

// Lets the bottom navigation reach the edge of phones with a home indicator.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script below may set the mode and layout before React starts, so the two can differ.
    <html
      lang="en"
      data-mode="dark"
      className={`${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${MODE_SCRIPT};${LAYOUT_SCRIPT}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
