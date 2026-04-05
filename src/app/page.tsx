'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  Heart, Phone, Clock, Shield, CheckCircle, Star, ArrowRight, Menu, X,
  Users, Home, Building2, MessageCircle, Award, UserCheck,
  Stethoscope, MapPin, Mail, Headphones, BadgeCheck, HeartHandshake,
  Activity, ShieldCheck, ArrowDown, ChevronRight
} from 'lucide-react'

// ===================== CONFIG =====================
const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '5545988250695'
const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=Olá! Gostaria de saber mais sobre os serviços da Mãos Amigas.`

// ===================== DATA =====================
const NAV_ITEMS = [
  { label: 'Início', href: '#inicio' },
  { label: 'Quem Somos', href: '#quem-somos' },
  { label: 'Serviços', href: '#servicos' },
  { label: 'Como Funciona', href: '#como-funciona' },
  { label: 'Depoimentos', href: '#depoimentos' },
]

const STATS = [
  { value: '24h', label: 'Disponível', icon: Clock },
  { value: '100%', label: 'Qualificados', icon: BadgeCheck },
  { value: 'ZERO', label: 'Carência', icon: ShieldCheck },
  { value: '+100', label: 'Famílias atendidas', icon: Users },
]

const BENEFITS = [
  { icon: UserCheck, title: 'Cuidadores Verificados', description: 'Processo seletivo rigoroso com checagem de antecedentes e referências profissionais.' },
  { icon: Shield, title: 'Sem Vínculo Trabalhista', description: 'Você contrata o serviço, não o funcionário. Toda burocracia trabalhista é nossa.' },
  { icon: HeartHandshake, title: 'Supervisão Contínua', description: 'Acompanhamento técnico frequente para garantir qualidade do atendimento.' },
  { icon: Clock, title: 'Disponibilidade 24h', description: 'Plantões diurnos, noturnos, finais de semana e feriados sem interrupção.' },
  { icon: Award, title: 'Sem Carência', description: 'Início imediato. Sem período de espera para começar a receber cuidados.' },
  { icon: Headphones, title: 'Suporte Dedicado', description: 'Canal direto para dúvidas, ajustes e emergências a qualquer momento.' },
]

const STEPS = [
  { number: '01', title: 'Entre em contato', description: 'Fale conosco pelo WhatsApp. Vamos entender a necessidade da sua família.', icon: MessageCircle },
  { number: '02', title: 'Avaliação gratuita', description: 'Avaliação completa do paciente, sem compromisso e sem custo.', icon: Stethoscope },
  { number: '03', title: 'Cuidador ideal', description: 'Selecionamos o profissional mais adequado para o perfil do seu familiar.', icon: UserCheck },
  { number: '04', title: 'Início imediato', description: 'Atendimento começa rapidamente, com supervisão contínua.', icon: Heart },
]

const SERVICES = [
  { icon: Home, title: 'Atendimento Domiciliar', description: 'Cuidadores no conforto do lar para atividades diárias, medicação e bem-estar.', features: ['Banho e higiene', 'Alimentação', 'Medicação', 'Companhia e estímulo'] },
  { icon: Building2, title: 'Acompanhamento Hospitalar', description: 'Presença contínua durante internações para conforto e segurança.', features: ['Plantão diurno/noturno', 'Suporte emocional', 'Comunicação com equipe médica'] },
  { icon: Activity, title: 'Cuidados Especializados', description: 'Profissionais com experiência em condições que exigem atenção técnica.', features: ['Alzheimer / Demência', 'Pós-operatório', 'Acamados', 'Traqueostomia / Sondas'] },
]

const CONDITIONS = [
  'Alzheimer e Demências', 'Parkinson', 'AVC / Sequelas', 'Pós-operatório',
  'Acamados', 'Diabetes', 'Hipertensão', 'DPOC',
  'Fraturas e quedas', 'Traqueostomia', 'Sondas e ostomias', 'Cuidados paliativos',
]

const TESTIMONIALS = [
  { name: 'Maria Aparecida S.', role: 'Filha de paciente', text: 'Minha mãe tem Alzheimer e encontrar a Mãos Amigas foi uma bênção. A cuidadora é atenciosa, paciente e trata minha mãe com muito carinho. Finalmente tenho tranquilidade.', rating: 5, image: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&h=150&fit=crop&crop=face' },
  { name: 'Carlos Roberto M.', role: 'Filho de paciente', text: 'Depois de muita pesquisa, escolhemos a Mãos Amigas. O processo foi rápido, o cuidador é excelente e o acompanhamento da empresa é constante. Recomendo sem hesitar.', rating: 5, image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&h=150&fit=crop&crop=face' },
  { name: 'Ana Beatriz L.', role: 'Neta de paciente', text: 'Meu avô precisava de cuidados 24h após uma queda. Em menos de 48h a Mãos Amigas já havia iniciado o atendimento. Profissionalismo exemplar.', rating: 5, image: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop&crop=face' },
]

// ===================== INTERSECTION OBSERVER HOOK =====================
function useInView(threshold = 0.15) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true) }, { threshold })
    obs.observe(el)
    return () => obs.disconnect()
  }, [threshold])
  return { ref, visible }
}

function Section({ children, className = '', id }: { children: React.ReactNode; className?: string; id?: string }) {
  const { ref, visible } = useInView()
  return (
    <section
      id={id}
      ref={ref}
      className={`transition-all duration-700 ${visible ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0'} ${className}`}
    >
      {children}
    </section>
  )
}

// ===================== WHATSAPP INLINE CTA =====================
function WhatsAppCTA({ label = 'Fale Conosco no WhatsApp', size = 'lg', className = '' }: { label?: string; size?: 'lg' | 'md'; className?: string }) {
  const padClass = size === 'lg' ? 'px-8 py-4 text-base' : 'px-6 py-3 text-sm'
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`group inline-flex items-center justify-center gap-3 rounded-2xl bg-emerald-600 font-bold text-white shadow-xl transition-all hover:-translate-y-0.5 hover:bg-emerald-700 hover:shadow-2xl ${padClass} ${className}`}
    >
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
      {label}
      <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
    </a>
  )
}

// ===================== MAIN PAGE =====================
export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <div className="min-h-screen bg-white font-[family-name:var(--font-inter)]">
      {/* ========== NAVBAR ========== */}
      <nav className={`fixed left-0 right-0 top-0 z-50 transition-all duration-300 ${scrolled ? 'bg-white/95 shadow-md backdrop-blur-md' : 'bg-transparent'}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link href="#inicio" className="flex items-center gap-2">
            <Heart className={`h-7 w-7 transition-colors ${scrolled ? 'text-emerald-700' : 'text-white'}`} />
            <span className={`text-xl font-bold font-[family-name:var(--font-poppins)] transition-colors ${scrolled ? 'text-emerald-800' : 'text-white'}`}>Mãos Amigas</span>
          </Link>
          <div className="hidden items-center gap-8 lg:flex">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className={`text-sm font-medium transition-colors hover:text-emerald-400 ${scrolled ? 'text-slate-700' : 'text-white/90'}`}>{item.label}</Link>
            ))}
            <Link href="/trabalhe-conosco" className={`text-sm font-semibold transition-colors hover:text-emerald-400 ${scrolled ? 'text-emerald-700' : 'text-emerald-100'}`}>
              Trabalhe Conosco
            </Link>
            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-all hover:bg-emerald-700 hover:shadow-xl">
              <Phone className="h-4 w-4" /> WhatsApp
            </a>
          </div>
          <button onClick={() => setMenuOpen(!menuOpen)} className={`rounded-lg p-2 lg:hidden ${scrolled ? 'text-slate-700' : 'text-white'}`} aria-label="Menu">
            {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
        {menuOpen && (
          <div className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 shadow-lg lg:hidden">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className="block rounded-lg px-4 py-3 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-700">{item.label}</Link>
            ))}
            <Link href="/trabalhe-conosco" onClick={() => setMenuOpen(false)} className="block rounded-lg px-4 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
              Trabalhe Conosco
            </Link>
            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white">
              <Phone className="h-4 w-4" /> WhatsApp
            </a>
          </div>
        )}
      </nav>

      {/* ========== HERO ========== */}
      <section id="inicio" className="relative min-h-screen overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-700" />
        <div className="absolute -right-20 -top-20 h-96 w-96 rounded-full bg-emerald-600/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-32 h-[500px] w-[500px] rounded-full bg-teal-500/15 blur-3xl" />
        <div className="absolute right-1/4 top-1/3 h-64 w-64 rounded-full bg-emerald-400/10 blur-2xl" />
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: `radial-gradient(circle at 1px 1px, white 1px, transparent 0)`, backgroundSize: '40px 40px' }} />

        <div className="relative mx-auto flex min-h-screen max-w-7xl flex-col items-center justify-center px-4 py-32 sm:px-6 lg:flex-row lg:gap-16 lg:px-8">
          <div className="flex-1 text-center lg:text-left">
            <div className="animate-fade-in-up">
              <span className="mb-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-emerald-200 backdrop-blur-sm">
                <MapPin className="h-4 w-4" /> Cuidadores Especializados em Toledo - PR
              </span>
            </div>
            <h1 className="animate-fade-in-up animation-delay-200 mt-6 font-[family-name:var(--font-poppins)] text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              Cuidadores de confiança{' '}
              <span className="bg-gradient-to-r from-emerald-200 to-teal-200 bg-clip-text text-transparent">para quem você ama</span>
            </h1>
            <p className="animate-fade-in-up animation-delay-400 mx-auto mt-6 max-w-xl text-lg leading-relaxed text-emerald-100/90 sm:text-xl lg:mx-0">
              Profissionais <strong className="text-white">selecionados e supervisionados</strong>, prontos para cuidar com carinho, segurança e dignidade. Atendimento 24h.
            </p>
            <div className="animate-fade-in-up animation-delay-600 mt-10 flex flex-col gap-4 sm:flex-row sm:justify-center lg:justify-start">
              <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center justify-center gap-3 rounded-2xl bg-white px-8 py-4 text-base font-bold text-emerald-800 shadow-xl transition-all hover:-translate-y-0.5 hover:shadow-2xl">
                <svg className="h-6 w-6 text-emerald-600" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                Fale Conosco no WhatsApp
                <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              </a>
              <Link href="/orcamento" className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/30 px-8 py-4 text-base font-semibold text-white backdrop-blur-sm transition-all hover:border-white/60 hover:bg-white/10">
                Solicitar Orçamento Grátis
              </Link>
            </div>
            <div className="animate-fade-in-up animation-delay-700 mt-4">
              <Link href="/trabalhe-conosco" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-100 transition hover:text-white">
                É cuidador ou da enfermagem? Trabalhe conosco
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="animate-fade-in-up animation-delay-800 mt-12 flex flex-wrap items-center justify-center gap-4 lg:justify-start">
              {['Cuidadores verificados', 'Atendimento domiciliar', 'Hospitalar', '24 horas'].map((badge) => (
                <span key={badge} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm text-emerald-100 backdrop-blur-sm">
                  <CheckCircle className="h-4 w-4 text-emerald-300" /> {badge}
                </span>
              ))}
            </div>
          </div>

          {/* Hero image */}
          <div className="mt-12 flex-1 lg:mt-0">
            <div className="animate-fade-in animation-delay-400 relative mx-auto max-w-md lg:max-w-lg">
              <div className="absolute -inset-4 rounded-3xl bg-gradient-to-br from-emerald-400/20 to-teal-300/20 blur-2xl" />
              <div className="relative overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/20">
                <Image src="https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?w=600&h=750&fit=crop&crop=center" alt="Cuidadora com paciente idoso" width={600} height={750} className="h-auto w-full object-cover" priority />
                <div className="absolute inset-0 bg-gradient-to-t from-emerald-900/40 to-transparent" />
              </div>
              <div className="absolute -bottom-4 -left-4 rounded-2xl bg-white p-4 shadow-xl sm:-left-8">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-emerald-100 p-2"><ShieldCheck className="h-6 w-6 text-emerald-700" /></div>
                  <div>
                    <p className="text-sm font-bold text-slate-800">+100 famílias</p>
                    <p className="text-xs text-slate-500">confiam em nós</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 animate-bounce"><ArrowDown className="h-6 w-6 text-white/50" /></div>
      </section>

      {/* ========== STATS ========== */}
      <div className="relative -mt-1 bg-emerald-800">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-0 divide-x divide-emerald-600/50 sm:grid-cols-4">
            {STATS.map((s) => (
              <div key={s.label} className="flex flex-col items-center py-8 sm:py-10">
                <s.icon className="mb-2 h-6 w-6 text-emerald-300" />
                <span className="font-[family-name:var(--font-poppins)] text-3xl font-extrabold text-white sm:text-4xl">{s.value}</span>
                <span className="mt-1 text-sm text-emerald-200">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========== QUEM SOMOS ========== */}
      <Section id="quem-somos" className="bg-stone-50 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-16 lg:flex-row">
            <div className="flex-1">
              <div className="relative">
                <div className="absolute -inset-4 rounded-3xl bg-emerald-100/50" />
                <Image src="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=600&h=500&fit=crop" alt="Equipe Mãos Amigas" width={600} height={500} className="relative rounded-2xl object-cover shadow-lg" />
                <div className="absolute -bottom-6 -right-6 rounded-2xl bg-white p-5 shadow-xl">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-emerald-600 p-3"><Heart className="h-6 w-6 text-white" /></div>
                    <div>
                      <p className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-emerald-800">5+</p>
                      <p className="text-sm text-slate-500">anos cuidando</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex-1">
              <span className="mb-4 inline-block rounded-full bg-emerald-100 px-4 py-1.5 text-sm font-semibold text-emerald-700">Quem Somos</span>
              <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl">
                Cuidado humano com <span className="text-emerald-700">excelência profissional</span>
              </h2>
              <p className="mt-6 text-lg leading-relaxed text-slate-600">
                A <strong className="text-slate-800">Mãos Amigas</strong> nasceu da necessidade de oferecer um serviço de cuidadores que fosse, ao mesmo tempo, profissional e humanizado. Selecionamos cada profissional com rigor, treinamos com dedicação e acompanhamos com proximidade.
              </p>
              <p className="mt-4 text-lg leading-relaxed text-slate-600">
                Nosso compromisso é com a <strong className="text-slate-800">dignidade</strong> e o <strong className="text-slate-800">bem-estar</strong> de cada paciente, trazendo tranquilidade para toda a família.
              </p>
              <div className="mt-8 grid grid-cols-2 gap-4">
                {[
                  { icon: BadgeCheck, text: 'Profissionais qualificados' },
                  { icon: Shield, text: 'Empresa regularizada' },
                  { icon: HeartHandshake, text: 'Atendimento humanizado' },
                  { icon: Award, text: 'Supervisão técnica' },
                ].map((item) => (
                  <div key={item.text} className="flex items-center gap-2.5">
                    <item.icon className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span className="text-sm font-medium text-slate-700">{item.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ========== BENEFÍCIOS ========== */}
      <Section className="bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="mb-4 inline-block rounded-full bg-emerald-100 px-4 py-1.5 text-sm font-semibold text-emerald-700">Diferenciais</span>
            <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl">Por que escolher a Mãos Amigas?</h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-500">Serviço completo, seguro e humanizado para total tranquilidade da sua família.</p>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="group rounded-2xl border border-slate-100 bg-white p-8 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg">
                <div className="mb-5 inline-flex rounded-xl bg-emerald-50 p-3 transition-colors group-hover:bg-emerald-100">
                  <b.icon className="h-7 w-7 text-emerald-600" />
                </div>
                <h3 className="font-[family-name:var(--font-poppins)] text-lg font-bold text-slate-800">{b.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-500">{b.description}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ========== COMO FUNCIONA ========== */}
      <Section id="como-funciona" className="relative overflow-hidden bg-emerald-900 py-20 sm:py-28">
        <div className="absolute -right-40 -top-40 h-80 w-80 rounded-full bg-emerald-700/30 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-80 w-80 rounded-full bg-teal-600/20 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="mb-4 inline-block rounded-full bg-emerald-800 px-4 py-1.5 text-sm font-semibold text-emerald-300">Como Funciona</span>
            <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-white sm:text-4xl">Simples, rápido e sem burocracia</h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-emerald-200">Em 4 passos simples, seu familiar recebe o cuidado que merece.</p>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, idx) => (
              <div key={step.number} className="relative text-center">
                {idx < STEPS.length - 1 && <div className="absolute left-1/2 top-10 hidden h-0.5 w-full bg-gradient-to-r from-emerald-500 to-emerald-600/0 lg:block" />}
                <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl bg-emerald-800 shadow-lg ring-4 ring-emerald-700/50">
                  <step.icon className="h-9 w-9 text-emerald-300" />
                  <span className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white shadow">{step.number}</span>
                </div>
                <h3 className="font-[family-name:var(--font-poppins)] text-lg font-bold text-white">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-emerald-200/80">{step.description}</p>
              </div>
            ))}
          </div>
          <div className="mt-16 text-center">
            <WhatsAppCTA label="Fale com um especialista agora" className="bg-white !text-emerald-800 hover:!bg-emerald-50" />
            <p className="mt-3 text-sm text-emerald-300">Resposta rápida no WhatsApp</p>
          </div>
        </div>
      </Section>

      {/* ========== SERVIÇOS ========== */}
      <Section id="servicos" className="bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="mb-4 inline-block rounded-full bg-emerald-100 px-4 py-1.5 text-sm font-semibold text-emerald-700">Nossos Serviços</span>
            <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl">Cuidados para cada necessidade</h2>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-8 lg:grid-cols-3">
            {SERVICES.map((svc) => (
              <div key={svc.title} className="group overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                <div className="bg-gradient-to-br from-emerald-600 to-teal-600 px-8 py-8">
                  <svc.icon className="h-10 w-10 text-white" />
                  <h3 className="mt-4 font-[family-name:var(--font-poppins)] text-xl font-bold text-white">{svc.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-emerald-100">{svc.description}</p>
                </div>
                <div className="px-8 py-6">
                  <ul className="space-y-3">
                    {svc.features.map((f) => (
                      <li key={f} className="flex items-center gap-2.5 text-sm text-slate-600">
                        <CheckCircle className="h-4 w-4 shrink-0 text-emerald-500" /> {f}
                      </li>
                    ))}
                  </ul>
                  <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-600 transition-colors hover:text-emerald-700">
                    Saiba mais <ChevronRight className="h-4 w-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ========== CONDIÇÕES ========== */}
      <Section className="bg-stone-50 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-12 lg:flex-row lg:gap-20">
            <div className="flex-1">
              <span className="mb-4 inline-block rounded-full bg-emerald-100 px-4 py-1.5 text-sm font-semibold text-emerald-700">Especialidades</span>
              <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl">Condições que atendemos</h2>
              <p className="mt-4 text-lg text-slate-500">Nossa equipe é preparada para lidar com diversas condições de saúde, sempre com orientação e supervisão técnica.</p>
              <WhatsAppCTA label="Consulte sua necessidade" size="md" className="mt-8" />
            </div>
            <div className="flex-1">
              <div className="grid grid-cols-2 gap-3">
                {CONDITIONS.map((c) => (
                  <div key={c} className="flex items-center gap-2.5 rounded-xl bg-white px-4 py-3.5 shadow-sm ring-1 ring-slate-100 transition-colors hover:ring-emerald-200">
                    <CheckCircle className="h-4 w-4 shrink-0 text-emerald-500" />
                    <span className="text-sm font-medium text-slate-700">{c}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ========== DEPOIMENTOS ========== */}
      <Section id="depoimentos" className="bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <span className="mb-4 inline-block rounded-full bg-emerald-100 px-4 py-1.5 text-sm font-semibold text-emerald-700">Depoimentos</span>
            <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl">O que as famílias dizem</h2>
          </div>
          <div className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="group rounded-2xl border border-slate-100 bg-white p-8 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                <div className="mb-4 flex gap-1">
                  {Array.from({ length: t.rating }).map((_, i) => (
                    <Star key={i} className="h-5 w-5 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-sm leading-relaxed text-slate-600 italic">&ldquo;{t.text}&rdquo;</p>
                <div className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-6">
                  <Image src={t.image} alt={t.name} width={48} height={48} className="h-12 w-12 rounded-full object-cover ring-2 ring-emerald-100" />
                  <div>
                    <p className="text-sm font-bold text-slate-800">{t.name}</p>
                    <p className="text-xs text-slate-500">{t.role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ========== GARANTIA ========== */}
      <Section className="bg-stone-50 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-gradient-to-br from-emerald-800 to-teal-700 px-6 py-16 text-center shadow-xl sm:px-16">
            <ShieldCheck className="mx-auto h-14 w-14 text-emerald-300" />
            <h2 className="mt-6 font-[family-name:var(--font-poppins)] text-3xl font-bold text-white sm:text-4xl">Nossa Garantia</h2>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-emerald-100">
              Se por qualquer motivo você não estiver satisfeito com o cuidador, realizamos a troca sem nenhum custo adicional. Seu conforto e confiança são nossa prioridade.
            </p>
            <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-3">
              {[
                { icon: BadgeCheck, title: 'Cuidadores Verificados', desc: 'Checagem completa de antecedentes' },
                { icon: Shield, title: 'Empresa Regularizada', desc: 'CNPJ ativo e documentação em dia' },
                { icon: HeartHandshake, title: 'Troca Sem Custo', desc: 'Não gostou? Trocamos o profissional' },
              ].map((item) => (
                <div key={item.title} className="rounded-2xl bg-white/10 p-6 backdrop-blur-sm">
                  <item.icon className="mx-auto h-8 w-8 text-emerald-300" />
                  <h3 className="mt-3 text-base font-bold text-white">{item.title}</h3>
                  <p className="mt-1 text-sm text-emerald-200">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* ========== CTA FINAL ========== */}
      <Section className="bg-white py-20 sm:py-28">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <h2 className="font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800 sm:text-4xl lg:text-5xl">
            Seu familiar merece o <span className="text-emerald-700">melhor cuidado</span>
          </h2>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-500">Não espere mais. Entre em contato agora e descubra como podemos ajudar sua família com carinho e profissionalismo.</p>
          <div className="mt-10">
            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="animate-pulse-soft group inline-flex items-center gap-3 rounded-2xl bg-emerald-600 px-10 py-5 text-lg font-bold text-white shadow-xl transition-all hover:bg-emerald-700 hover:shadow-2xl">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              Fale Conosco Agora
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </a>
          </div>
          <p className="mt-4 text-sm text-slate-400">Resposta rápida no WhatsApp - sem compromisso</p>
        </div>
      </Section>

      {/* ========== FOOTER ========== */}
      <footer className="border-t border-slate-800 bg-slate-900 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="flex items-center gap-2">
                <Heart className="h-7 w-7 text-emerald-400" />
                <span className="text-xl font-bold font-[family-name:var(--font-poppins)] text-white">Mãos Amigas</span>
              </div>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-400">
                Cuidadores de confiança para quem você ama. Profissionais qualificados e supervisionados em Toledo-PR e região.
              </p>
              <div className="mt-6 space-y-2">
                <div className="flex items-center gap-2 text-sm text-slate-400"><MapPin className="h-4 w-4 text-emerald-500" /> Toledo - PR</div>
                <div className="flex items-center gap-2 text-sm text-slate-400"><Phone className="h-4 w-4 text-emerald-500" /> (45) 98825-0695</div>
                <div className="flex items-center gap-2 text-sm text-slate-400"><Mail className="h-4 w-4 text-emerald-500" /> contato@maosamigas.com</div>
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">Navegação</h4>
              <ul className="mt-4 space-y-3">
                {NAV_ITEMS.map((item) => (
                  <li key={item.href}><Link href={item.href} className="text-sm text-slate-400 transition-colors hover:text-emerald-400">{item.label}</Link></li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-300">Informações</h4>
              <ul className="mt-4 space-y-3">
                <li className="text-sm text-slate-400">CNPJ: XX.XXX.XXX/0001-XX</li>
                <li><Link href="/trabalhe-conosco" className="text-sm text-slate-400 transition-colors hover:text-emerald-400">Trabalhe conosco</Link></li>
                <li><Link href="/login" className="text-sm text-slate-400 transition-colors hover:text-emerald-400">Área Administrativa</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-12 border-t border-slate-800 pt-8 text-center">
            <p className="text-sm text-slate-500">&copy; {new Date().getFullYear()} Mãos Amigas. Todos os direitos reservados.</p>
          </div>
        </div>
      </footer>

      {/* ========== FLOATING WHATSAPP ========== */}
      <a
        href={WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-6 right-6 z-50 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 shadow-xl transition-all hover:-translate-y-1 hover:bg-emerald-600 hover:shadow-2xl"
        aria-label="WhatsApp"
      >
        <svg className="h-8 w-8 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
      </a>
    </div>
  )
}
