import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import Link from 'next/link'
import { AlertCircle, ChevronRight, ClipboardList, Clock, FileCheck, FileText, Inbox, Users } from 'lucide-react'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import CasosAvaliacaoPage from '@/app/dashboard/casos-avaliacao/page'

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect('/login')
  }

  const userRole = session.user?.role || 'AVALIADOR'
  const userName = session.user?.name || 'Usuário'

  if (userRole === 'ADMIN') {
    const [
      totalPacientes,
      totalAvaliacoes,
      propostasEnviadas,
      contratosAtivos,
      alocacaoPendente,
      novosLeads,
      recentPacientes,
      avaliacoesEmAndamento,
      propostasRascunho,
      propostasAceitas,
      casosDisponiveis,
      convitesPendentes,
    ] = await Promise.all([
      prisma.patient.count(),
      prisma.evaluation.count(),
      prisma.proposal.count({ where: { status: 'ENVIADA' } }),
      prisma.contract.count({ where: { status: { in: ['GERADO', 'ASSINADO'] } } }),
      prisma.patient.count({
        where: { status: { in: ['CONTRATADO', 'ALOCACAO_PENDENTE'] } },
      }),
      prisma.leadRequest.count({ where: { status: 'NOVO' } }),
      prisma.patient.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.evaluation.count({ where: { status: 'EM_ANDAMENTO' } }),
      prisma.proposal.count({ where: { status: 'RASCUNHO' } }),
      prisma.proposal.count({ where: { status: 'ACEITA' } }),
      prisma.evaluationCase.count({
        where: {
          status: 'DISPONIVEL',
          assignedEvaluatorId: null,
          evaluationId: null,
        },
      }),
      prisma.shift.count({ where: { acceptanceStatus: 'PENDENTE' } }),
    ])

    const statusLabels: Record<string, string> = {
      LEAD: 'Lead',
      AVALIADO: 'Avaliado',
      PROPOSTA_ENVIADA: 'Proposta Enviada',
      ACEITO: 'Aceito',
      CONTRATADO: 'Contratado',
      ALOCACAO_PENDENTE: 'Alocação Pendente',
      ATIVO: 'Ativo',
    }

    const statusColors: Record<string, string> = {
      LEAD: 'bg-gray-100 text-gray-700',
      AVALIADO: 'bg-amber-100 text-amber-700',
      PROPOSTA_ENVIADA: 'bg-blue-100 text-blue-700',
      ACEITO: 'bg-emerald-100 text-emerald-700',
      CONTRATADO: 'bg-teal-100 text-teal-700',
      ALOCACAO_PENDENTE: 'bg-orange-100 text-orange-700',
      ATIVO: 'bg-green-100 text-green-700',
    }

    const stats = [
      { label: 'Novos Leads', value: novosLeads, icon: Inbox, color: 'bg-indigo-500', href: '/dashboard/casos-avaliacao?leadStatus=NOVO' },
      { label: 'Casos de Avaliação', value: casosDisponiveis, icon: ClipboardList, color: 'bg-cyan-500', href: '/dashboard/casos-avaliacao' },
      { label: 'Total Pacientes', value: totalPacientes, icon: Users, color: 'bg-teal-500', href: '/dashboard/pacientes' },
      { label: 'Avaliações', value: totalAvaliacoes, icon: ClipboardList, color: 'bg-amber-500', href: '/dashboard/avaliacoes' },
      { label: 'Propostas Enviadas', value: propostasEnviadas, icon: FileText, color: 'bg-blue-500', href: '/dashboard/comercial' },
      { label: 'Contratos Ativos', value: contratosAtivos, icon: FileCheck, color: 'bg-emerald-500', href: '/dashboard/comercial?tab=contratos' },
      { label: 'Alocação Pendente', value: alocacaoPendente, icon: Clock, color: 'bg-orange-500', href: '/dashboard/alocacao' },
    ]

    const pendingActions: { label: string; count: number; href: string; color: string; priority: number }[] = []
    if (novosLeads > 0) pendingActions.push({ label: 'Leads aguardando contato', count: novosLeads, href: '/dashboard/casos-avaliacao?leadStatus=NOVO', color: 'text-indigo-600 bg-indigo-50', priority: 1 })
    if (casosDisponiveis > 0) pendingActions.push({ label: 'Casos elegíveis para avaliação', count: casosDisponiveis, href: '/dashboard/casos-avaliacao', color: 'text-cyan-700 bg-cyan-50', priority: 2 })
    if (avaliacoesEmAndamento > 0) pendingActions.push({ label: 'Avaliações em andamento', count: avaliacoesEmAndamento, href: '/dashboard/avaliacoes', color: 'text-amber-600 bg-amber-50', priority: 3 })
    if (propostasRascunho > 0) pendingActions.push({ label: 'Propostas em rascunho', count: propostasRascunho, href: '/dashboard/comercial', color: 'text-slate-600 bg-slate-50', priority: 4 })
    if (propostasEnviadas > 0) pendingActions.push({ label: 'Propostas aguardando aceite', count: propostasEnviadas, href: '/dashboard/comercial', color: 'text-blue-600 bg-blue-50', priority: 5 })
    if (propostasAceitas > 0) pendingActions.push({ label: 'Propostas aceitas sem contrato', count: propostasAceitas, href: '/dashboard/comercial', color: 'text-emerald-600 bg-emerald-50', priority: 6 })
    if (alocacaoPendente > 0) pendingActions.push({ label: 'Pacientes com alocação pendente', count: alocacaoPendente, href: '/dashboard/alocacao', color: 'text-orange-600 bg-orange-50', priority: 7 })
    if (convitesPendentes > 0) pendingActions.push({ label: 'Convites aguardando resposta', count: convitesPendentes, href: '/dashboard/alocacao', color: 'text-purple-600 bg-purple-50', priority: 8 })
    pendingActions.sort((a, b) => a.priority - b.priority)

    return (
      <div>
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-800">Bem-vindo(a), {userName.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-slate-500">Veja um resumo geral do sistema Mãos Amigas.</p>
        </div>

        <div className="mb-8 grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-7">
          {stats.map((stat) => (
            <Link key={stat.label} href={stat.href} className="group overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition-all hover:shadow-md hover:ring-teal-300">
              <div className="flex items-center gap-4 p-5">
                <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg ${stat.color}`}>
                  <stat.icon className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-500">{stat.label}</p>
                  <p className="text-2xl font-bold text-slate-800">{stat.value}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>

        {pendingActions.length > 0 && (
          <div className="mb-8 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
              <AlertCircle className="h-5 w-5 text-amber-500" />
              <h2 className="text-lg font-semibold text-slate-800">Pendências</h2>
              <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {pendingActions.reduce((sum, action) => sum + action.count, 0)}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {pendingActions.map((action) => (
                <Link key={action.label} href={action.href} className="flex items-center justify-between px-6 py-3.5 transition-colors hover:bg-slate-50">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold ${action.color}`}>
                      {action.count}
                    </span>
                    <span className="text-sm font-medium text-slate-700">{action.label}</span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-800">Pacientes Recentes</h2>
            <Link href="/dashboard/pacientes" className="text-sm font-medium text-teal-600 hover:text-teal-700">
              Ver todos
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recentPacientes.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-400">Nenhum paciente cadastrado ainda.</div>
            ) : (
              recentPacientes.map((patient) => (
                <Link key={patient.id} href={`/dashboard/pacientes/${patient.id}`} className="flex items-center justify-between px-6 py-4 transition-colors hover:bg-slate-50">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-100 text-sm font-semibold text-teal-700">
                      {patient.name.split(' ').map((part: string) => part[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-sm font-medium text-slate-700">{patient.name}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[patient.status] || ''}`}>
                      {statusLabels[patient.status] || patient.status}
                    </span>
                    <span className="text-xs text-slate-400">{new Date(patient.createdAt).toLocaleDateString('pt-BR')}</span>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    )
  }
  return <CasosAvaliacaoPage />
}
