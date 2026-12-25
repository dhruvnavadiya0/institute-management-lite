import "@fontsource-variable/dm-sans";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClassDesk — Institute Management Lite",
  description:
    "Operations dashboard for coaching institutes: enquiries, admissions, attendance, fees, and read-only AI assistant.",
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
