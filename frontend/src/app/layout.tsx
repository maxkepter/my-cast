import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "My-Cast — Livestream & Podcast Studio",
  description:
    "Nền tảng Livestream và Video Podcast độ trễ siêu thấp chuyên nghiệp cho Creator",
};

const fontVariables = {
  "--font-geist-sans":
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  "--font-geist-mono":
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
} as React.CSSProperties;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" style={fontVariables} className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-[#1c1c1c] text-[#ececec] font-sans selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
