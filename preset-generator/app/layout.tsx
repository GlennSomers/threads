import type { Metadata } from "next";
import Nav from "@/components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lightroom Preset Generator",
  description: "Turn a reference look into a Lightroom preset. Photos stay in your browser.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <Nav />
        <main className="mx-auto max-w-5xl px-4 pb-20 pt-6">{children}</main>
      </body>
    </html>
  );
}
