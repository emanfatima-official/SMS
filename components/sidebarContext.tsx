'use client'

// ============================================================
// SIDEBAR OPEN / CLOSE
// Header ka 3 lines wala button toggle() chalata hai,
// Sidebar open ki value dekh kar khud ko dikhata ya chhupata hai.
// ============================================================
import { createContext, useContext, useState, ReactNode } from 'react'

const SidebarContext = createContext({ open: true, toggle: () => {} })

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true) // shuru mein sidebar khula rahega

  return (
    <SidebarContext.Provider value={{ open, toggle: () => setOpen((o) => !o) }}>
      {children}
    </SidebarContext.Provider>
  )
}

export const useSidebar = () => useContext(SidebarContext)