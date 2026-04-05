import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import Sidebar from "@/components/Sidebar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  const userName = session.user?.name || "Usuário";
  const userRole = session.user?.role || "AVALIADOR";

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar userName={userName} userRole={userRole} />

      {/* Main content */}
      <main className="lg:pl-64">
        <div className="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
          {/* Spacer for mobile hamburger */}
          <div className="h-8 lg:hidden" />
          {children}
        </div>
      </main>
    </div>
  );
}
