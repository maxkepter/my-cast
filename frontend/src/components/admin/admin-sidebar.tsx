"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Link2,
  LogOut,
  LucideIcon,
  Server,
  Settings,
  Users,
  Video,
} from "lucide-react";

interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
  disabled?: boolean;
}

const navItems: NavItem[] = [
  {
    title: "Dashboard",
    href: "/admin",
    icon: LayoutDashboard,
  },
  {
    title: "Storage Nodes",
    href: "/admin/storage-nodes",
    icon: Server,
  },
  {
    title: "Quản lý Video",
    href: "/admin/videos",
    disabled: true,
    badge: "Sắp có",
    icon: Video,
  },
  {
    title: "Người dùng",
    href: "/admin/users",
    disabled: true,
    badge: "Sắp có",
    icon: Users,
  },
  {
    title: "Cài đặt",
    href: "/admin/settings",
    disabled: true,
    badge: "Sắp có",
    icon: Settings,
  },
];

export function AdminSidebar() {
  const pathname = usePathname();

  const isItemActive = (href: string) => {
    if (href === "/admin") {
      return pathname === "/admin";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex flex-col h-full bg-[#141414] text-[#ececec]">
      {/* Brand Header */}
      <div className="h-16 flex items-center px-3 md:px-5 border-b border-[#525252]/40 gap-3">
        <Link href="/admin" className="flex items-center gap-3 group min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#9bf73c] text-[#1c1c1c] shadow-lg shadow-[#9bf73c]/20 group-hover:scale-105 transition-transform font-bold">
            <Link2 className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div className="hidden md:flex flex-col min-w-0">
            <span className="text-base font-bold tracking-tight text-[#ececec] flex items-center gap-1.5 truncate">
              MyCast
              <span className="inline-flex items-center rounded bg-[#2e5410] px-1.5 py-0.2 text-[10px] font-semibold text-[#9bf73c] border border-[#5aa616]/40 uppercase">
                Admin
              </span>
            </span>
            <span className="text-[11px] text-[#8a8a8a] font-medium -mt-0.5 truncate">
              Operations Hub
            </span>
          </div>
        </Link>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 py-4 px-2 md:px-3 space-y-1.5 overflow-y-auto">
        <div className="hidden md:block px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8a8a8a]">
          Quản trị hệ thống
        </div>
        {navItems.map((item) => {
          const active = isItemActive(item.href);
          const Icon = item.icon;

          if (item.disabled) {
            return (
              <div
                key={item.href}
                className="group relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#525252] cursor-not-allowed select-none justify-center md:justify-start"
                title={`${item.title} (Sắp ra mắt)`}
              >
                <Icon className="h-5 w-5 shrink-0 text-[#525252]" />
                <span className="hidden md:inline truncate">{item.title}</span>
                {item.badge && (
                  <span className="hidden md:inline-block ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2d2d2d] text-[#8a8a8a] border border-[#525252]/30">
                    {item.badge}
                  </span>
                )}
              </div>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 justify-center md:justify-start ${
                active
                  ? "bg-[#2d2d2d] text-[#ececec] shadow-sm"
                  : "text-[#8a8a8a] hover:bg-[#2d2d2d]/50 hover:text-[#ececec]"
              }`}
            >
              {/* Active left indicator bar */}
              {active && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#9bf73c]" />
              )}
              <Icon
                className={`h-5 w-5 shrink-0 transition-colors ${
                  active
                    ? "text-[#9bf73c]"
                    : "text-[#8a8a8a] group-hover:text-[#ececec]"
                }`}
              />
              <span className="hidden md:inline truncate">{item.title}</span>
              {item.badge && (
                <span className="hidden md:inline-block ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#9bf73c]/10 text-[#9bf73c] border border-[#9bf73c]/30">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer / Portal Return */}
      <div className="p-2 md:p-3 border-t border-[#525252]/40">
        <Link
          href="/"
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#8a8a8a] hover:bg-[#2d2d2d]/60 hover:text-[#ececec] transition-colors justify-center md:justify-start"
          title="Về trang chủ MyCast"
        >
          <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline truncate">Về Trang chủ</span>
        </Link>
      </div>
    </div>
  );
}
