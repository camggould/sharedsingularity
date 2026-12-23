import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shared Singularity",
  description:
    "Match opt-in GitHub issues with developers donating unused AI coding quota via the local quotapool CLI.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
