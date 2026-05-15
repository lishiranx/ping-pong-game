import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "乒乓球",
  description: "乒乓球小游戏",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full flex flex-col bg-gray-950">{children}</body>
    </html>
  );
}
