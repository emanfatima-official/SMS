import AuthGuard from "@/components/AuthGuard";
import { SchoolProvider } from "@/components/schoolContext";
import { SidebarProvider } from '@/components/sidebarContext'
import type { Metadata } from "next";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import PermissionGuard from "@/components/PermissionGuard";

export const metadata: Metadata = {
  title: "School Management System",
  description: "Muslim Model High School, Pattoki",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SchoolProvider>
         <SidebarProvider>
        <AuthGuard>
        <div className="flex min-h-screen">
          
          <Sidebar />
                   <div className="min-w-0 flex-1"><PermissionGuard>{children}</PermissionGuard></div>
        </div>
        </AuthGuard>
        </SidebarProvider>
        </SchoolProvider>
      </body>
    </html>
  );
}