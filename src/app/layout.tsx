import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SecondFit — Second-hand, First Fit",
  description:
    "AI virtual try-on and flat-measurement Fit Confidence for one-of-one second-hand & vintage garments. Built for HackTheFashion Global'26 Track 3: Fashion for Everyone.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
