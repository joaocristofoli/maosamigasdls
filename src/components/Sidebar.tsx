"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { LayoutDashboard, Users, ClipboardList, FileText, FileCheck, Calendar, ScrollText, Stethoscope, DollarSign, Wallet, UserCog, Settings, LogOut, Menu, X, Heart, Briefcase, Siren } from 'lucide-react';

interface SidebarProps {
  userName: string;
  userRole: string;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const adminNavGroups: NavGroup[] = [
  {
    label: "Operacional",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Casos de Avaliação", href: "/dashboard/casos-avaliacao", icon: ClipboardList },
      { label: "Avaliações", href: "/dashboard/avaliacoes", icon: ClipboardList },
      { label: "Comercial", href: "/dashboard/comercial", icon: Briefcase },
      { label: "Contratos", href: "/dashboard/contratos", icon: FileCheck },
      { label: "Pacientes", href: "/dashboard/pacientes", icon: Users },
      { label: "Alocação", href: "/dashboard/alocacao", icon: Calendar },
      { label: "Emergência", href: "/dashboard/emergencia", icon: Siren },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { label: "Candidatos", href: "/dashboard/candidatos", icon: FileText },
      { label: "Profissionais", href: "/dashboard/profissionais", icon: Stethoscope },
    ],
  },
  {
    label: "Configurações",
    items: [
      { label: "Precificação", href: "/dashboard/precificacao", icon: DollarSign },
      { label: "Escalonamento", href: "/dashboard/escalonamento", icon: Settings },
      { label: "Usuários", href: "/dashboard/usuarios", icon: UserCog },
      { label: "Modelos de Contrato", href: "/dashboard/modelos-contrato", icon: ScrollText },
    ],
  },
  {
    label: "Financeiro",
    items: [
      { label: "Financeiro", href: "/dashboard/financeiro", icon: Wallet },
    ],
  },
];

const avaliadorNavGroups: NavGroup[] = [
  {
    label: "Operacional",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Avaliações", href: "/dashboard/avaliacoes", icon: ClipboardList },
    ],
  },
];

export default function Sidebar({ userName, userRole }: SidebarProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleSignOut() {
    await signOut({ redirect: false, callbackUrl: "/login" });
    window.location.href = "/login";
  }

  const navGroups = userRole === "ADMIN" ? adminNavGroups : avaliadorNavGroups;

  const roleLabel = userRole === "ADMIN" ? "Administrador" : "Avaliador";

  const isActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  };

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="fixed top-4 left-4 z-50 rounded-lg bg-teal-700 p-2 text-white shadow-lg lg:hidden"
        aria-label="Abrir menu"
      >
        {mobileOpen ? (
          <X className="h-6 w-6" />
        ) : (
          <Menu className="h-6 w-6" />
        )}
      </button>

      {/* Overlay for mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 transition-transform duration-300 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Company name */}
        <div className="flex h-16 items-center gap-2 border-b border-slate-700 px-6">
          <Heart className="h-6 w-6 text-teal-400" />
          <span className="text-xl font-bold text-teal-400">Mãos Amigas</span>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          {navGroups.map((group, gi) => (
            <div key={group.label} className={gi > 0 ? "mt-6" : ""}>
              {/* Group label */}
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive(item.href)
                          ? "bg-teal-600/20 text-teal-400"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                    >
                      <item.icon className={`h-5 w-5 ${isActive(item.href) ? 'text-teal-400' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* User info and logout */}
        <div className="border-t border-slate-700 p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
              {userName
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{userName}</p>
              <p className="text-xs text-slate-400">{roleLabel}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </aside>
    </>
  );
}
