import { redirect } from 'next/navigation'

interface LeadsRedirectPageProps {
  searchParams?: {
    status?: string
  }
}

export default function LeadsRedirectPage({ searchParams }: LeadsRedirectPageProps) {
  const status = searchParams?.status?.trim()
  const target = status
    ? `/dashboard/casos-avaliacao?leadStatus=${encodeURIComponent(status)}`
    : '/dashboard/casos-avaliacao'

  redirect(target)
}
