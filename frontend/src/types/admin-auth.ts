import { ReactNode } from "react";
import { User } from "./auth";

export interface AdminAuthStatus {
  isAdmin: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  user: User | null;
}

export interface AdminGuardProps {
  children: ReactNode;
  fallbackUrl?: string; // Mặc định '/admin/login'
}
