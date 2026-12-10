"use client";

import React, { ReactNode, useState } from "react";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";

export interface AppShellNavbarProps {
  initialQuery?: string;
  onSearch?: (query: string) => void;
}

export interface AppShellProps {
  children: ReactNode;
  defaultSidebarCollapsed?: boolean;
  canvasVariant?: "dark" | "deep";
  mainClassName?: string;
  navbarProps?: AppShellNavbarProps;
}

export function AppShell({
  children,
  defaultSidebarCollapsed = false,
  canvasVariant = "dark",
  mainClassName = "flex-1 overflow-y-auto",
  navbarProps,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    defaultSidebarCollapsed,
  );

  const canvasClass =
    canvasVariant === "deep" ? "bg-[#141414]" : "bg-[#1c1c1c]";

  return (
    <div
      className={`min-h-screen flex flex-col ${canvasClass} text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]`}
    >
      <YtNavbar
        initialQuery={navbarProps?.initialQuery}
        onSearch={navbarProps?.onSearch}
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />
        <main className={mainClassName}>{children}</main>
      </div>
    </div>
  );
}
