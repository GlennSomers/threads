import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Preset Generator: a Lightroom preset from your shoot and a look you love",
  description:
    "Pick a reference and a few of your photos. Get a Lightroom preset with sliders you can read and undo, not a baked filter. Photos stay in your browser.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
