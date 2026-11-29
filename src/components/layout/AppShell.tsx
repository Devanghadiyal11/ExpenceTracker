"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Plane,
  Receipt,
  Scale,
  Search,
  Settings,
  Sparkles,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { SafeUser } from "@/types";
import { cn } from "@/lib/utilities/cn";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/plans", label: "Temporary Plans", icon: Plane },
  { href: "/households", label: "Rent & Monthly", icon: Home },
  { href: "/finance", label: "Personal Finance", icon: Wallet },
  { href: "/insights", label: "Smart Insights", icon: Sparkles },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/balances", label: "Balances", icon: Scale },
  { href: "/friends", label: "Friends", icon: UserPlus },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Profile / Settings", icon: Settings },
];

const MOBILE_TABS = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/balances", label: "Balances", icon: Scale },
  { href: "/households", label: "Bills", icon: FileText },
];

const UserContext = React.createContext<SafeUser | null>(null);

export function useCurrentUser() {
  return React.useContext(UserContext);
}

export function AppShell({
  user,
  children,
}: {
  user: SafeUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      })
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Logged out");
    router.push("/login");
    router.refresh();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/expenses?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <UserContext.Provider value={user}>
      <div className="min-h-screen flex bg-[var(--background)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border)] bg-[var(--card)]">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-[var(--border)]">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white font-bold text-sm">
            SM
          </div>
          <span className="text-lg font-bold tracking-tight">SplitMate</span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
                    : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.href === "/notifications" && unreadCount > 0 && (
                  <span className="rounded-full bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border)] p-3">
          <div className="flex items-center justify-between rounded-lg bg-[var(--muted)] px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.fullName}</p>
              <p className="truncate text-xs text-[var(--muted-foreground)] font-mono">
                ID: {user.friendId}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[#DC2626]"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-24 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--card)]/95 px-4 lg:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 hover:bg-[var(--muted)]"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link href="/dashboard" className="lg:hidden flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#2563EB] text-white font-bold text-xs">
                SM
              </div>
              <span className="font-bold">SplitMate</span>
            </Link>
          </div>

          <form
            onSubmit={handleSearch}
            className="hidden sm:flex flex-1 max-w-md items-center relative"
          >
            <Search className="absolute left-3 h-4 w-4 text-[var(--muted-foreground)]" />
            <input
              type="search"
              placeholder="Search expenses..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </form>

          <div className="flex items-center gap-2">
            <Link
              href="/notifications"
              className="relative rounded-lg p-2 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#DC2626]" />
              )}
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm font-medium hover:bg-[var(--muted)]"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2563EB] text-xs font-bold text-white">
                {user.fullName.charAt(0).toUpperCase()}
              </span>
              <span className="hidden md:inline max-w-[120px] truncate">
                {user.fullName}
              </span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[80vw] bg-[var(--card)] h-full flex flex-col border-r border-[var(--border)] z-10">
            <div className="flex h-16 items-center justify-between px-4 border-b border-[var(--border)]">
              <span className="font-bold text-lg">SplitMate</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium",
                      active
                        ? "bg-blue-50 text-[#2563EB] dark:bg-blue-950/60 dark:text-blue-400"
                        : "text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[var(--border)]">
              <button
                onClick={handleLogout}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation: Home, Expenses, Balances, Bills, More */}
      <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden flex items-center justify-around border-t border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-xs min-h-[60px] pb-[env(safe-area-inset-bottom)] px-1">
        {MOBILE_TABS.map((tab) => {
          const active =
            pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium",
                active ? "text-[#2563EB]" : "text-[var(--muted-foreground)]"
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={cn(
            "flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium",
            mobileMenuOpen ? "text-[#2563EB]" : "text-[var(--muted-foreground)]"
          )}
          aria-label="More navigation options"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>
    </div>
    </UserContext.Provider>
  );
}
