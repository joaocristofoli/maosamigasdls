'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { fetchJson, fetchMutation } from '@/lib/api'
import Breadcrumbs from '@/components/Breadcrumbs'
import UnavailableDatesEditor from '@/components/UnavailableDatesEditor'
import {
  buildPersistedCareSchedule,
  parseCareNeedsData as parsePersistedCareNeedsData,
  parseCareScheduleData as parsePersistedCareScheduleData,
  type ServiceScheduleDay,
} from '@/lib/care-plan'
import { formatPatientCityLabel } from '@/lib/city-format'
import { deriveScheduleMetrics, deriveLegacyCareNeedsFields, calculateHoursBetween } from '@/lib/schedule-utils'
import type { DerivedScheduleMetrics } from '@/lib/schedule-utils'
import {
  CARE_TYPE,
  defaultDurationHoursForServiceType,
  normalizeAllowedProfessionalTypes,
  normalizeCareType,
  normalizeServiceCategory,
  normalizeServiceSelections,
  SERVICE_CATEGORY,
  serviceCategoryLabel,
  type ServiceSelection,
} from '@/lib/service-catalog'

// ─── Types ──────────────────────────────────────────────────────────
interface Patient {
  id: string
  name: string
  phone?: string
  address?: string
  neighborhood?: string
  city?: string
  state?: string
  birthDate?: string
  email?: string
  cpf?: string
}

interface LeadContext {
  id: string
  relationship: string
  requesterName: string
  requesterPhone: string
  requesterEmail?: string | null
  requesterCpf?: string | null
  patientCity?: string | null
  patientAge?: number | null
  healthCondition?: string | null
  careType?: string | null
  urgency?: string | null
  patientId?: string | null
}

interface EvaluationCaseContext {
  id: string
  city: string
  status: string
  assignedEvaluatorId: number | null
  patient?: {
    id: number
    name: string
    city: string
    phone: string
  } | null
  lead: LeadContext
  evaluation?: {
    id: number
    status: string
    currentStep: number
    createdAt: string
  } | null
}

interface EvaluationItem {
  id: string
  patientId: string
  evaluatorId: string
  status: string
  currentStep: number
  riskLevel: string | null
  recommendedProfType: string | null
  discovery: string | null
  personalData: string | null
  diagnoses: string | null
  fallHistory: string | null
  assistiveDevices: string | null
  medications: string | null
  abemid: string | null
  katzScale: string | null
  contractClauses: string | null
  careNeeds: string | null
  careSchedule: string | null
  matchPreferences: string | null
  clinicalCondition: string
  createdAt: string
  updatedAt: string
  patient: { name: string }
  evaluator: { name: string }
  evaluationCase?: { id: number; status: string } | null
}

interface ServiceType {
  id: number
  code: string
  name: string
  category: string
  baseHours: number | null
  defaultDurationHours: number | null
  fixedValue: number | null
  allowedProfessionalTypes: string[]
  active: boolean
}

interface DiscoveryData {
  triggerEvent: string
  currentCareScenario: string
  stressLevel: number
  whatKeepsAwake: string
  urgency: string
  urgencyReason: string
  fears: string[]
  caregiverHistory: string
}

interface CareNeedsData {
  careType: string
  services: ServiceSelection[]
  additionalServices: ServiceSelection[]
  shiftType: string
  hoursPerDay: number
  shiftsPerMonth: number
  notes: string
}

interface CareScheduleDay {
  day: number
  start: string
  end: string
  hours: number
}

interface CareScheduleData {
  days: CareScheduleDay[]
  serviceDays: ServiceScheduleDay[]
  startDate: string
  endDate: string
  isIndefinite: boolean
  monthlyExceptions: number[]
  yearlyExceptions: string[]
  notes: string
}

interface MatchPreferencesData {
  preferredGender: string
  requirements: string[]
  avoidTraits: string[]
  notes: string
}

interface PersonalDataData {
  fullName: string
  cpf: string
  age: string
  phone: string
  sex: string
  weight: string
  height: string
  address: string
  emergencyContact: string
  emergencyPhone: string
  temperament: string
  preferences: string
  negativeTraits: string
  dailyRoutine: string
}

interface DiagnosesData {
  neurological: string[]
  cardiovascular: string[]
  respiratory: string[]
  mobility: string[]
  endocrine: string[]
  psychiatric: string[]
  gastro: string[]
}

interface MedicationsData {
  volume: string
  medicationList: string
  allergies: string
}

interface AbemidData {
  consciousness: string
  breathing: string
  feeding: string
  medication: string
  skinIntegrity: string
  eliminations: string
}

interface KatzScaleData {
  bathing: string
  dressing: string
  hygiene: string
  transfer: string
  continence: string
  feeding: string
}

interface ContractClausesData {
  medicationSeparation: string
  medicationAdmin: string
  supplies: string
  meals: string
  hygieneBath: string
  laundry: string
  vitalSigns: string
  stimulation: string
  cleaning: string
  externalAccompaniment: string
}

interface EvaluationDraftSnapshot {
  version: 1
  savedAt: number
  editingId: string | null
  selectedPatientId: string
  selectedLeadId: string
  selectedCaseId: string
  currentStep: number
  discovery: DiscoveryData
  careNeeds: CareNeedsData
  careSchedule: CareScheduleData
  matchPreferences: MatchPreferencesData
  personalData: PersonalDataData
  diagnoses: DiagnosesData
  fallHistory: string
  assistiveDevices: string[]
  medications: MedicationsData
  abemid: AbemidData
  katzScale: KatzScaleData
  contractClauses: ContractClausesData
  leadContext: LeadContext | null
  dataInherited: boolean
}

// ─── Constants ──────────────────────────────────────────────────────

const STEP_LABELS_ADMIN = [
  'Descoberta',
  'Dados Pessoais',
  'Diagnósticos',
  'ABEMID & Katz',
  'Rotina & Responsabilidades',
  'Necessidade de Atendimento',
  'Preferências de Match',
  'Confirmação',
]

const STEP_LABELS_AVALIADOR = [
  'Descoberta',
  'Dados Pessoais',
  'Diagnósticos',
  'ABEMID & Katz',
  'Rotina & Responsabilidades',
  'Necessidade de Atendimento',
  'Preferências de Match',
  'Confirmação',
]

const EVALUATION_DRAFT_STORAGE_PREFIX = 'maos-avaliacao-draft:v1'

const TRIGGER_EVENTS = [
  'Queda recente', 'Piora cognitiva', 'Alta hospitalar', 'Sobrecarga familiar',
  'Diagnóstico novo', 'Cuidador anterior falhou', 'Falecimento do cônjuge',
  'Burnout familiar', 'Viagem da família', 'Fim das férias do cuidador',
  'Piora na mobilidade', 'Alucinações/Delírios', 'Agressividade',
  'Incontinência súbita', 'Desnutrição/Perda de peso', 'Erro na medicação',
  'Úlcera de pressão', 'Fuga/Wanderlust', 'Necessidade de companhia',
  'Pós-Cirúrgico', 'Outro',
]

const CARE_SCENARIOS = [
  'Cônjuge idoso (Vulnerável)', 'Filho(a) trabalha fora', 'Revezamento (Desgaste)',
  'Cuidador informal/vizinho', 'Sozinho dia todo (URGENTE)', 'Sozinho à noite',
  'Cuidador atual inexperiente', 'Instituição (ILPI)', 'Rotativa de diaristas',
  'Família mora longe', 'Netos cuidando', 'Home Care (Plano) insuficiente',
  'Internado (Alta breve)',
]

const URGENCY_LEVELS = [
  { value: 'BAIXA', label: 'BAIXA', color: 'bg-green-100 text-green-700 border-green-300 ring-green-500' },
  { value: 'MODERADA', label: 'MODERADA', color: 'bg-yellow-100 text-yellow-700 border-yellow-300 ring-yellow-500' },
  { value: 'ALTA', label: 'ALTA', color: 'bg-orange-100 text-orange-700 border-orange-300 ring-orange-500' },
  { value: 'CRITICA', label: 'CRÍTICA', color: 'bg-red-100 text-red-700 border-red-300 ring-red-500' },
]

const FEARS_OPTIONS = [
  'Segurança/Quedas', 'Medicação errada', 'Alimentação/Engasgo', 'Higiene precária',
  'Solidão/Depressão', 'Sobrecarga familiar', 'Custo financeiro', 'Confiança no estranho',
  'Rotatividade', 'Qualidade técnica', 'Vínculo afetivo', 'Privacidade da casa',
  'Agressividade do paciente', 'Sono irregular', 'Contaminações', 'Furtos/Danos',
  'Abandono de posto',
]

const CAREGIVER_HISTORY_OPTIONS = [
  'Nunca tiveram', 'Positiva (Mesma empresa)', 'Positiva (Outra empresa)',
  'Positiva (Informal)', 'Negativa (Técnica)', 'Negativa (Comportamental)',
  'Negativa (Faltas)', 'Negativa (Roubo)', 'Neutra',
]

const SHIFT_TYPES = [
  { value: 'DIURNO', label: 'Diurno (6h-18h)', icon: '☀️' },
  { value: 'NOTURNO', label: 'Noturno (18h-6h)', icon: '🌙' },
  { value: 'INTEGRAL', label: 'Integral (24h)', icon: '🔄' },
]

const DAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const MATCH_REQUIREMENTS = [
  'Experiência com Alzheimer/Demência',
  'Experiência com Acamados',
  'Experiência com Sondas/GTT',
  'Experiência com Insulina',
  'Experiência com Traqueostomia',
  'Experiência com Curativos',
  'Habilitação (CNH)',
  'Não fumante',
  'Disponibilidade para pernoite',
  'Disponibilidade para fins de semana',
  'Disponibilidade para feriados',
  'Experiência com Crianças',
  'Experiência com Pós-Cirúrgico',
  'Experiência com Psiquiatria',
  'Formação Técnica em Enfermagem',
]

const AVOID_TRAITS = [
  'Uso de celular excessivo',
  'Atrasos frequentes',
  'Falta de paciência',
  'Não saber cozinhar',
  'Não gostar de animais',
  'Muito conversador(a)',
  'Muito reservado(a)',
  'Rigidez com horários',
  'Flexibilidade excessiva',
  'Sem experiência prévia',
]

interface EscalationRule {
  id: number
  conditionCode: string
  conditionName: string
  category: string
  minProfessional: string
}

type DiagnosisCategoryDefinition = {
  key: keyof DiagnosesData
  category: string
  label: string
}

const DIAGNOSIS_CATEGORY_CONFIG: DiagnosisCategoryDefinition[] = [
  { key: 'neurological', category: 'NEUROLOGICO', label: 'Neurológico' },
  { key: 'cardiovascular', category: 'CARDIOVASCULAR', label: 'Cardiovascular' },
  { key: 'respiratory', category: 'RESPIRATORIO', label: 'Respiratório' },
  { key: 'mobility', category: 'MOBILIDADE', label: 'Mobilidade' },
  { key: 'endocrine', category: 'ENDOCRINO', label: 'Endócrino' },
  { key: 'psychiatric', category: 'PSIQUIATRICO', label: 'Psiquiátrico' },
  { key: 'gastro', category: 'GASTRO', label: 'Gastro' },
]

const DIAGNOSIS_DISPLAY_ORDER: Record<keyof DiagnosesData, string[]> = {
  neurological: [
    'ALZHEIMER_INICIAL',
    'ALZHEIMER_MODERADO',
    'ALZHEIMER_AVANCADO',
    'PARKINSON',
    'AVC_SEQUELAS_LEVES',
    'AVC_SEQUELAS_GRAVES',
    'DEMENCIA_VASCULAR',
    'CORPOS_DE_LEWY',
    'TRAUMATISMO_CRANIANO',
    'ESCLEROSE_MULTIPLA',
    'EPILEPSIA_CONVULSOES',
    'TREMOR_ESSENCIAL',
  ],
  cardiovascular: [
    'HIPERTENSAO_CONTROLADA',
    'HIPERTENSAO_DESCONTROLADA',
    'INSUFICIENCIA_CARDIACA',
    'ARRITMIA',
    'PORTADOR_MARCAPASSO',
    'ANGINA_INFARTO_PREVIO',
    'TROMBOSE_TVP',
    'VARIZES_SEVERAS',
    'ANEURISMA',
  ],
  respiratory: [
    'DPOC',
    'ASMA',
    'EMBOLIA_PULMONAR',
    'FIBROSE_PULMONAR',
    'PNEUMONIA_RECENTE',
    'USO_OCASIONAL_O2',
    'USO_CONTINUO_O2',
    'TRAQUEOSTOMIA',
  ],
  mobility: [
    'ARTROSE_ARTRITE',
    'OSTEOPOROSE',
    'FRATURA_FEMUR_RECENTE',
    'PROTESE_QUADRIL_JOELHO',
    'AMPUTACAO',
    'CADEIRANTE',
    'ACAMADO',
    'ANDADOR_BENGALA',
    'RISCO_QUEDA_ELEVADO',
  ],
  endocrine: [],
  psychiatric: [
    'DEPRESSAO',
    'ANSIEDADE_GENERALIZADA',
    'BIPOLARIDADE',
    'ESQUIZOFRENIA',
    'SINDROME_PANICO',
  ],
  gastro: [
    'GASTRITE_REFLUXO',
    'CONSTIPACAO_CRONICA',
    'INCONTINENCIA_FECAL',
    'USO_COLOSTOMIA',
  ],
}

const FALL_HISTORY_OPTIONS = [
  'Nenhuma queda relatada', 'Queda < 1 mês (Alto Risco)', 'Queda 1-3 meses',
  'Queda 3-6 meses', 'Queda > 1 ano', 'Quedas frequentes/recorrentes',
  'Queda com fratura grave', 'Medo excessivo de cair',
]

const ASSISTIVE_DEVICES = [
  'Óculos', 'Aparelho Auditivo', 'Dentadura/Prótese', 'Andador', 'Bengala',
  'Cadeira de Rodas', 'Cadeira de Banho', 'Cama Hospitalar', 'Colchão Pneumático',
  'Guincho', 'Barra de Apoio',
]

const MEDICATION_VOLUME_OPTIONS = [
  { value: 'NENHUM', label: 'Nenhum' },
  { value: 'BAIXO_1_3', label: '1-3 Baixo' },
  { value: 'MEDIO_4_7', label: '4-7 Médio' },
  { value: 'POLIFARMACIA_8MAIS', label: '8+ Polifarmácia' },
]

// Step 6 ABEMID options
const ABEMID_SECTIONS: {
  key: keyof AbemidData
  label: string
  options: { code: string; label: string }[]
}[] = [
  {
    key: 'consciousness',
    label: 'Consciência e Orientação',
    options: [
      { code: 'LUCIDO', label: 'Lúcido' },
      { code: 'DESORIENTADO_TEMPO', label: 'Desorientado no Tempo' },
      { code: 'DESORIENTADO_ESPACO', label: 'Desorientado no Espaço' },
      { code: 'ESQUECIMENTOS_FREQUENTES', label: 'Esquecimentos frequentes' },
      { code: 'AGITACAO_PSICOMOTORA', label: 'Agitação Psicomotora' },
      { code: 'AGRESSIVIDADE_VERBAL_FISICA', label: 'Agressividade Verbal/Física' },
      { code: 'NAO_RESPONSIVO_COMA', label: 'Não responsivo / Coma' },
      { code: 'ESTUPOROSO', label: 'Estuporoso' },
    ],
  },
  {
    key: 'breathing',
    label: 'Respiração',
    options: [
      { code: 'AR_AMBIENTE_NORMAL', label: 'Ar Ambiente (Normal)' },
      { code: 'CANSACO_ESFORCOS', label: 'Cansaço aos esforços' },
      { code: 'O2_SN_CATETER', label: 'O2 S/N (Cateter)' },
      { code: 'O2_CONTINUO', label: 'O2 Contínuo' },
      { code: 'NEBULIZACAO_FREQUENTE', label: 'Nebulização frequente' },
      { code: 'CPAP_BIPAP_NOTURNO', label: 'Uso de CPAP/BiPAP noturno' },
      { code: 'TRAQUEOSTOMIA_ABEMID', label: 'Traqueostomia' },
      { code: 'VENTILACAO_MECANICA', label: 'Ventilação Mecânica' },
    ],
  },
  {
    key: 'feeding',
    label: 'Alimentação',
    options: [
      { code: 'ORAL_SEM_RESTRICOES', label: 'Oral (Sem restrições)' },
      { code: 'ORAL_PASTOSA_CREMOSA', label: 'Oral (Pastosa/Cremosa)' },
      { code: 'ORAL_LIQUIDA_ESPESSADA', label: 'Oral (Líquida espessada)' },
      { code: 'ORAL_DA_NA_BOCA', label: 'Oral (Precisa que dê na boca)' },
      { code: 'SONDA_NASOENTERAL_SNE', label: 'Sonda Nasoenteral (SNE)' },
      { code: 'GASTROSTOMIA_GTT', label: 'Gastrostomia (GTT)' },
      { code: 'NUTRICAO_PARENTERAL_NPT', label: 'Nutrição Parenteral (NPT)' },
      { code: 'ALTO_RISCO_BRONCOASPIRACAO', label: 'Alto Risco Broncoaspiração' },
    ],
  },
  {
    key: 'medication',
    label: 'Terapêutica Medicamentosa',
    options: [
      { code: 'NAO_USA_MEDICAMENTOS', label: 'Não usa medicamentos' },
      { code: 'ORAL_TOMA_SOZINHO', label: 'Oral (Toma sozinho)' },
      { code: 'ORAL_SUPERVISAO', label: 'Oral (Supervisão)' },
      { code: 'ORAL_ADMINISTRADO', label: 'Oral (Administrado)' },
      { code: 'TOPICA_POMADAS_COLIRIOS', label: 'Tópica (Pomadas/Colírios)' },
      { code: 'SUBCUTANEA_INSULINA_CLEXANE', label: 'Subcutânea (Insulina/Clexane)' },
      { code: 'INTRAMUSCULAR', label: 'Intramuscular' },
      { code: 'INTRAVENOSA_SORO_ANTIBIOTICO', label: 'Intravenosa (Soro/Antibiótico)' },
    ],
  },
  {
    key: 'skinIntegrity',
    label: 'Integridade Cutânea',
    options: [
      { code: 'PELE_INTEGRA', label: 'Pele Íntegra' },
      { code: 'PELE_RESSECADA_FINA', label: 'Pele Ressecada/Fina' },
      { code: 'HEMATOMAS_MANCHAS', label: 'Hematomas/Manchas' },
      { code: 'DERMATITE_FRALDA', label: 'Dermatite (Fralda)' },
      { code: 'LESAO_PRESSAO_GRAU1', label: 'Lesão Pressão Grau 1' },
      { code: 'LESAO_PRESSAO_GRAU2', label: 'Lesão Pressão Grau 2 (Aberta)' },
      { code: 'LESAO_PRESSAO_GRAU3', label: 'Lesão Pressão Grau 3 (Profunda)' },
      { code: 'LESAO_GRAU4_NECROSE', label: 'Lesão Grau 4 / Necrose' },
    ],
  },
  {
    key: 'eliminations',
    label: 'Eliminações Fisiológicas',
    options: [
      { code: 'CONTINENTE_VAI_WC', label: 'Continente (Vai ao WC)' },
      { code: 'INCONT_URINARIA_OCASIONAL', label: 'Incont. Urinária Ocasional' },
      { code: 'USA_FRALDA_URINA', label: 'Usa Fralda (Urina)' },
      { code: 'USA_FRALDA_FEZES', label: 'Usa Fralda (Fezes)' },
      { code: 'UROSTOMIA_COLOSTOMIA', label: 'Urostomia/Colostomia' },
      { code: 'SONDA_VESICAL_DEMORA_SVD', label: 'Sonda Vesical Demora (SVD)' },
      { code: 'CISTOSTOMIA', label: 'Cistostomia' },
      { code: 'CATETERISMO_INTERMITENTE', label: 'Cateterismo Intermitente' },
    ],
  },
]

// Katz
const KATZ_ITEMS: { key: keyof KatzScaleData; label: string }[] = [
  { key: 'bathing', label: 'Banho' },
  { key: 'dressing', label: 'Vestir-se' },
  { key: 'hygiene', label: 'Higiene Pessoal' },
  { key: 'transfer', label: 'Transferência' },
  { key: 'continence', label: 'Continência' },
  { key: 'feeding', label: 'Alimentação' },
]

const KATZ_OPTIONS = [
  { value: 'S', label: 'Sempre independente', shortLabel: 'S', color: 'bg-green-100 text-green-700 border-green-300 ring-green-500' },
  { value: 'AV', label: 'Às vezes precisa de ajuda', shortLabel: 'AV', color: 'bg-yellow-100 text-yellow-700 border-yellow-300 ring-yellow-500' },
  { value: 'SEMPRE', label: 'Dependente total', shortLabel: 'Sempre', color: 'bg-red-100 text-red-700 border-red-300 ring-red-500' },
]

// Contract sections
const CONTRACT_SECTIONS: {
  key: keyof ContractClausesData
  label: string
  note?: string
  options: string[]
}[] = [
  {
    key: 'medicationSeparation',
    label: 'Separação de Medicamentos',
    options: [
      'Família separa (Caixa Diária)',
      'Cuidador separa (Conforme Receita)',
      'Farmácia Externa (Sachês)',
      'Enfermeiro Supervisor (Visita Semanal)',
    ],
  },
  {
    key: 'medicationAdmin',
    label: 'Administração (Dar na boca)',
    options: [
      'Paciente toma sozinho (Apenas lembrete)',
      'Cuidador entrega na mão (Supervisiona)',
      'Cuidador administra (Amassa/Dilui/Sonda)',
    ],
  },
  {
    key: 'supplies',
    label: 'Insumos (Luvas/Fraldas)',
    options: [
      'Família fornece todos',
      'Empresa fornece (+ taxa mensal)',
      'Família compra fraldas, empresa luvas',
      'Não se aplica',
    ],
  },
  {
    key: 'meals',
    label: 'Refeições do Paciente',
    options: [
      'Família deixa pronta/congelada',
      'Cuidador cozinha o básico',
      'Marmitaria Externa',
    ],
  },
  {
    key: 'hygieneBath',
    label: 'Higiene e Banho',
    options: [
      'Paciente faz sozinho',
      'Cuidador supervisiona/prepara água',
      'Cuidador dá banho no chuveiro',
      'Banho no leito (Dependência total)',
    ],
  },
  {
    key: 'laundry',
    label: 'Trato com Roupas',
    options: [
      'Família/Lavanderia externa',
      'Cuidador coloca na máquina+varal',
    ],
  },
  {
    key: 'vitalSigns',
    label: 'Sinais Vitais',
    options: [
      'Não necessário',
      '1x/dia ou SN',
      'Controle Rigoroso (Turno) + Glicemia/Saturação',
    ],
  },
  {
    key: 'stimulation',
    label: 'Estimulação (Física/Cognitiva)',
    options: [
      'Nenhuma',
      'Caminhada dentro de casa',
      'Exercícios passivos',
      'Passeios externos regulares',
    ],
  },
  {
    key: 'cleaning',
    label: 'Limpeza e Arrumação',
    note: 'O foco é o paciente. Limpeza pesada não inclusa.',
    options: [
      'Apenas Quarto e Banheiro',
      'Áreas Comuns do paciente',
      'Não incluído',
    ],
  },
  {
    key: 'externalAccompaniment',
    label: 'Acompanhamento Externo',
    options: [
      'Não (Fica em casa)',
      'Consultas ocasionais (Familiar leva)',
      'Terapias frequentes (Familiar transporte)',
      'Cuidador acompanha de Uber/Taxi sozinho',
    ],
  },
]

// ─── Defaults ───────────────────────────────────────────────────────

const defaultDiscovery: DiscoveryData = {
  triggerEvent: '',
  currentCareScenario: '',
  stressLevel: 5,
  whatKeepsAwake: '',
  urgency: '',
  urgencyReason: '',
  fears: [],
  caregiverHistory: '',
}

const defaultCareNeeds: CareNeedsData = {
  careType: '',
  services: [],
  additionalServices: [],
  shiftType: '',
  hoursPerDay: 12,
  shiftsPerMonth: 20,
  notes: '',
}

const defaultCareSchedule: CareScheduleData = {
  days: [],
  serviceDays: [],
  startDate: '',
  endDate: '',
  isIndefinite: false,
  monthlyExceptions: [],
  yearlyExceptions: [],
  notes: '',
}

const defaultMatchPreferences: MatchPreferencesData = {
  preferredGender: '',
  requirements: [],
  avoidTraits: [],
  notes: '',
}

const defaultPersonalData: PersonalDataData = {
  fullName: '', cpf: '', age: '', phone: '', sex: '', weight: '', height: '',
  address: '', emergencyContact: '', emergencyPhone: '',
  temperament: '', preferences: '', negativeTraits: '', dailyRoutine: '',
}

const defaultDiagnoses: DiagnosesData = {
  neurological: [], cardiovascular: [], respiratory: [], mobility: [],
  endocrine: [], psychiatric: [], gastro: [],
}

const defaultMedications: MedicationsData = {
  volume: '', medicationList: '', allergies: '',
}

const defaultAbemid: AbemidData = {
  consciousness: '', breathing: '', feeding: '', medication: '',
  skinIntegrity: '', eliminations: '',
}

const defaultKatzScale: KatzScaleData = {
  bathing: '', dressing: '', hygiene: '', transfer: '',
  continence: '', feeding: '',
}

const defaultContractClauses: ContractClausesData = {
  medicationSeparation: '', medicationAdmin: '', supplies: '', meals: '',
  hygieneBath: '', laundry: '', vitalSigns: '', stimulation: '',
  cleaning: '', externalAccompaniment: '',
}

// ─── Helper Functions ───────────────────────────────────────────────

function parseJSON<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback
  try { return JSON.parse(str) } catch { return fallback }
}

function buildDiagnosisCategories(rules: EscalationRule[]) {
  return DIAGNOSIS_CATEGORY_CONFIG.map((config) => {
    const order = DIAGNOSIS_DISPLAY_ORDER[config.key]
    const items = rules
      .filter((rule) => rule.category === config.category)
      .map((rule) => ({
        code: rule.conditionCode,
        label: rule.conditionName,
      }))
      .sort((left, right) => {
        const leftIndex = order.indexOf(left.code)
        const rightIndex = order.indexOf(right.code)
        const normalizedLeftIndex = leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex
        const normalizedRightIndex = rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex

        if (normalizedLeftIndex !== normalizedRightIndex) {
          return normalizedLeftIndex - normalizedRightIndex
        }

        return left.label.localeCompare(right.label, 'pt-BR')
      })

    return {
      key: config.key,
      label: config.label,
      items,
    }
  }).filter((category) => category.items.length > 0)
}

function sanitizeDiagnosesWithRules(raw: DiagnosesData, rules: EscalationRule[]): DiagnosesData {
  const allowedByCategory = DIAGNOSIS_CATEGORY_CONFIG.reduce<Record<string, Set<string>>>((acc, config) => {
    acc[config.key] = new Set(
      rules
        .filter((rule) => rule.category === config.category)
        .map((rule) => rule.conditionCode)
    )
    return acc
  }, {})

  return {
    neurological: raw.neurological.filter((code) => allowedByCategory.neurological?.has(code)),
    cardiovascular: raw.cardiovascular.filter((code) => allowedByCategory.cardiovascular?.has(code)),
    respiratory: raw.respiratory.filter((code) => allowedByCategory.respiratory?.has(code)),
    mobility: raw.mobility.filter((code) => allowedByCategory.mobility?.has(code)),
    endocrine: raw.endocrine.filter((code) => allowedByCategory.endocrine?.has(code)),
    psychiatric: raw.psychiatric.filter((code) => allowedByCategory.psychiatric?.has(code)),
    gastro: raw.gastro.filter((code) => allowedByCategory.gastro?.has(code)),
  }
}

function normalizeCareNeedsData(raw: string | null | undefined) {
  const parsed = parsePersistedCareNeedsData(raw)
  const careType = normalizeCareType(parsed.careType) || ''
  const hasShiftComponent = careType === CARE_TYPE.PLANTAO || careType === CARE_TYPE.HIBRIDO

  return {
    ...defaultCareNeeds,
    ...parsed,
    careType,
    services: normalizeServiceSelections(parsed.services, SERVICE_CATEGORY.SERVICO),
    additionalServices: normalizeServiceSelections(parsed.additionalServices, SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO),
    shiftType: hasShiftComponent && typeof parsed.shiftType === 'string' ? parsed.shiftType : '',
    hoursPerDay: hasShiftComponent ? Number(parsed.hoursPerDay || defaultCareNeeds.hoursPerDay) : 0,
    shiftsPerMonth: hasShiftComponent ? Number(parsed.shiftsPerMonth || defaultCareNeeds.shiftsPerMonth) : 0,
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  } satisfies CareNeedsData
}

function sortScheduleDays(days: CareScheduleDay[]) {
  return [...days].sort((left, right) => {
    if (left.day !== right.day) return left.day - right.day
    if (left.start !== right.start) return left.start.localeCompare(right.start)
    return left.end.localeCompare(right.end)
  })
}

function normalizeCareScheduleData(
  raw: string | null | undefined,
  careTypeRaw: unknown = '',
  selectedServices: ServiceSelection[] = [],
) {
  const parsed = parsePersistedCareScheduleData(raw, careTypeRaw, selectedServices)

  return {
    ...defaultCareSchedule,
    ...parsed,
    days: sortScheduleDays(parsed.days),
    serviceDays: sortScheduleDays(parsed.serviceDays) as ServiceScheduleDay[],
    startDate: typeof parsed.startDate === 'string' ? parsed.startDate : '',
    endDate: typeof parsed.endDate === 'string' ? parsed.endDate : '',
    isIndefinite: Boolean(parsed.isIndefinite),
    monthlyExceptions: Array.isArray(parsed.monthlyExceptions) ? parsed.monthlyExceptions : [],
    yearlyExceptions: Array.isArray(parsed.yearlyExceptions) ? parsed.yearlyExceptions : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  } satisfies CareScheduleData
}

function buildServiceSelectionFromCatalog(serviceType: ServiceType, category: ServiceSelection['category']) {
  return {
    code: serviceType.code,
    name: serviceType.name,
    category,
    quantity: 1,
    durationHours: category === SERVICE_CATEGORY.SERVICO
      ? defaultDurationHoursForServiceType(serviceType)
      : null,
    fixedValue: serviceType.fixedValue,
    allowedProfessionalTypes: normalizeAllowedProfessionalTypes(serviceType.allowedProfessionalTypes),
  } satisfies ServiceSelection
}

function normalizeMatchPreferences(
  str: string | null | undefined,
  savedStep: number,
  matchStep: number
): MatchPreferencesData {
  const parsed = parseJSON<Partial<MatchPreferencesData>>(str, {})
  const normalized: MatchPreferencesData = {
    ...defaultMatchPreferences,
    ...parsed,
    preferredGender: typeof parsed.preferredGender === 'string' ? parsed.preferredGender : '',
    requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
    avoidTraits: Array.isArray(parsed.avoidTraits) ? parsed.avoidTraits : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  }

  // Compatibilidade: avaliações antigas em andamento salvavam "INDIFERENTE"
  // antes de o usuário chegar à etapa de preferências.
  if (
    savedStep <= matchStep &&
    normalized.preferredGender === 'INDIFERENTE' &&
    normalized.requirements.length === 0 &&
    normalized.avoidTraits.length === 0 &&
    !normalized.notes
  ) {
    normalized.preferredGender = ''
  }

  return normalized
}

function formatCpf(value?: string | null) {
  const digits = (value || '').replace(/\D/g, '').slice(0, 11)
  if (!digits) return ''
  if (digits.length <= 3) return digits
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
}

function formatPhoneBR(value?: string | null) {
  let digits = (value || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('55') && digits.length > 11) digits = digits.slice(2)
  digits = digits.slice(0, 11)

  const ddd = digits.slice(0, 2)
  const rest = digits.slice(2)

  if (digits.length <= 2) return `(${ddd}`
  if (digits.length <= 6) return `(${ddd}) ${rest}`
  if (digits.length <= 10) return `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`
  return `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('pt-BR')
}

function getStatusBadge(status: string) {
  if (status === 'CONCLUIDA') return { label: 'Concluída', cls: 'bg-green-100 text-green-700' }
  return { label: 'Em Andamento', cls: 'bg-yellow-100 text-yellow-700' }
}

function getRiskBadge(risk: string | null) {
  switch (risk) {
    case 'BAIXO': return { label: 'Baixo', cls: 'bg-green-100 text-green-700' }
    case 'MEDIO': return { label: 'Médio', cls: 'bg-yellow-100 text-yellow-700' }
    case 'ALTO': return { label: 'Alto', cls: 'bg-orange-100 text-orange-700' }
    case 'CRITICO': return { label: 'Crítico', cls: 'bg-red-100 text-red-700' }
    default: return { label: '-', cls: 'bg-slate-100 text-slate-500' }
  }
}

function getProfLabel(prof: string | null) {
  switch (prof) {
    case 'CUIDADOR': return 'Cuidador'
    case 'TECNICO_ENFERMAGEM': return 'Téc. Enfermagem'
    case 'ENFERMEIRO': return 'Enfermeiro'
    default: return prof || '-'
  }
}

function getStressLabel(level: number) {
  if (level <= 3) return 'Leve'
  if (level <= 6) return 'Moderada'
  return 'Crítica'
}

function getStressColor(level: number) {
  if (level <= 3) return 'text-green-600'
  if (level <= 6) return 'text-yellow-600'
  return 'text-red-600'
}

function calculateKatzLevel(katz: KatzScaleData) {
  const values = Object.values(katz).filter(v => v)
  if (values.length === 0) return null
  const sempre = values.filter(v => v === 'SEMPRE').length
  const av = values.filter(v => v === 'AV').length
  if (sempre >= 4) return 'DEPENDENCIA_TOTAL'
  if (sempre >= 2 || av >= 3) return 'DEPENDENCIA_PARCIAL'
  return 'INDEPENDENTE'
}

function getKatzLevelLabel(level: string | null) {
  switch (level) {
    case 'DEPENDENCIA_TOTAL': return { label: 'Dependência Total', cls: 'text-red-700 bg-red-50 border-red-200' }
    case 'DEPENDENCIA_PARCIAL': return { label: 'Dependência Parcial', cls: 'text-yellow-700 bg-yellow-50 border-yellow-200' }
    case 'INDEPENDENTE': return { label: 'Independente', cls: 'text-green-700 bg-green-50 border-green-200' }
    default: return { label: 'Não avaliado', cls: 'text-slate-500 bg-slate-50 border-slate-200' }
  }
}

// ─── Spinner Component ──────────────────────────────────────────────

function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  )
}

// ─── Stepper Component ──────────────────────────────────────────────

function Stepper({ stepLabels, currentStep, completedSteps }: { stepLabels: string[]; currentStep: number; completedSteps: number[] }) {
  return (
    <div className="mb-2">
      <div className="-mx-1 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max items-start px-1 sm:min-w-0 sm:px-0">
        {stepLabels.map((label, idx) => {
          const stepNum = idx + 1
          const isActive = stepNum === currentStep
          const isCompleted = completedSteps.includes(stepNum)
          return (
            <div key={stepNum} className="flex shrink-0 items-start sm:flex-1">
              <div className="flex w-[80px] flex-col items-center text-center sm:w-auto sm:flex-1">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-semibold leading-none transition-all sm:h-10 sm:w-10 sm:text-sm ${
                    isActive
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : isCompleted
                      ? 'border-green-500 bg-green-500 text-white'
                      : 'border-slate-300 bg-white text-slate-500'
                  }`}
                >
                  {isCompleted && !isActive ? (
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                  ) : (
                    stepNum
                  )}
                </div>
                <span className={`mt-2 min-h-[2.35rem] px-1 text-[10px] font-medium leading-snug sm:min-h-[2.6rem] sm:text-[11px] ${
                  isActive ? 'text-teal-700' : isCompleted ? 'text-green-600' : 'text-slate-400'
                }`}>
                  {label}
                </span>
              </div>
              {idx < stepLabels.length - 1 && (
                <div className={`mx-1 mt-4.5 h-0.5 w-5 shrink-0 sm:mx-2 sm:mt-5 sm:w-auto sm:flex-1 ${
                  isCompleted ? 'bg-green-400' : 'bg-slate-200'
                }`} />
              )}
            </div>
          )
        })}
        </div>
      </div>
      <p className="mt-2 text-center text-xs font-medium text-slate-500 sm:mt-3 sm:text-sm">
        Etapa {currentStep} de {stepLabels.length} — {stepLabels[currentStep - 1]}
      </p>
    </div>
  )
}

// ─── Collapsible Diagnosis Section ──────────────────────────────────

function DiagnosisCategorySection({
  category,
  selected,
  onToggle,
}: {
  category: { key: string; label: string; items: { code: string; label: string }[] }
  selected: string[]
  onToggle: (code: string) => void
}) {
  const [open, setOpen] = useState(selected.length > 0)
  const count = selected.length

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-slate-50"
      >
        <div className="flex items-center gap-3">
          <svg
            className={`h-4 w-4 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
            fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
          </svg>
          <span className="text-sm font-semibold text-slate-700">{category.label}</span>
        </div>
        {count > 0 && (
          <span className="inline-flex items-center rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-700">
            {count}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-slate-100 px-4 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {category.items.map((item) => (
              <label
                key={item.code}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                  selected.includes(item.code)
                    ? 'border-teal-300 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(item.code)}
                  onChange={() => onToggle(item.code)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                {item.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main Page Component ────────────────────────────────────────────

export default function AvaliacoesPage() {
  const { data: session } = useSession()
  const isAdmin = (session?.user as any)?.role === 'ADMIN'
  const stepLabels = isAdmin ? STEP_LABELS_ADMIN : STEP_LABELS_AVALIADOR
  const totalSteps = stepLabels.length

  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([])
  const [patients, setPatients] = useState<Patient[]>([])
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([])
  const [escalationRules, setEscalationRules] = useState<EscalationRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [escalationRulesLoading, setEscalationRulesLoading] = useState(false)
  const [escalationRulesError, setEscalationRulesError] = useState('')

  // Modal / Form state
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [currentStep, setCurrentStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [escalationAlert, setEscalationAlert] = useState<string | null>(null)
  const [detailModal, setDetailModal] = useState<EvaluationItem | null>(null)

  // Step 1: Descoberta
  const [discovery, setDiscovery] = useState<DiscoveryData>({ ...defaultDiscovery })
  // Step 2: Necessidade de Atendimento
  const [careNeeds, setCareNeeds] = useState<CareNeedsData>({ ...defaultCareNeeds })
  const [careSchedule, setCareSchedule] = useState<CareScheduleData>({ ...defaultCareSchedule })
  // Step 3: Preferências de Match
  const [matchPreferences, setMatchPreferences] = useState<MatchPreferencesData>({ ...defaultMatchPreferences })
  // Step 4: Dados Pessoais
  const [personalData, setPersonalData] = useState<PersonalDataData>({ ...defaultPersonalData })
  // Step 5: Diagnósticos
  const [diagnoses, setDiagnoses] = useState<DiagnosesData>({ ...defaultDiagnoses })
  const [fallHistory, setFallHistory] = useState('')
  const [assistiveDevices, setAssistiveDevices] = useState<string[]>([])
  const [medications, setMedications] = useState<MedicationsData>({ ...defaultMedications })
  // Step 6: ABEMID + Katz
  const [abemid, setAbemid] = useState<AbemidData>({ ...defaultAbemid })
  const [katzScale, setKatzScale] = useState<KatzScaleData>({ ...defaultKatzScale })
  // Step 5: Rotina & Responsabilidades
  const [contractClauses, setContractClauses] = useState<ContractClausesData>({ ...defaultContractClauses })

  // Patient selection for new evaluation
  const [selectedPatientId, setSelectedPatientId] = useState('')
  const [selectedLeadId, setSelectedLeadId] = useState('')
  const [selectedCaseId, setSelectedCaseId] = useState('')
  const [leadContext, setLeadContext] = useState<LeadContext | null>(null)

  // Flag to track if patient data was inherited
  const [dataInherited, setDataInherited] = useState(false)
  const initializedQueryRef = useRef('')
  const stepContentScrollRef = useRef<HTMLDivElement | null>(null)
  const restoredDraftKeysRef = useRef<Set<string>>(new Set())

  const draftStorageKey = useMemo(() => {
    if (editingId) return `${EVALUATION_DRAFT_STORAGE_PREFIX}:evaluation:${editingId}`
    if (selectedCaseId) return `${EVALUATION_DRAFT_STORAGE_PREFIX}:case:${selectedCaseId}`
    if (selectedLeadId) return `${EVALUATION_DRAFT_STORAGE_PREFIX}:lead:${selectedLeadId}`
    if (selectedPatientId) return `${EVALUATION_DRAFT_STORAGE_PREFIX}:patient:${selectedPatientId}`
    return null
  }, [editingId, selectedCaseId, selectedLeadId, selectedPatientId])

  const buildDraftSnapshot = useCallback((): EvaluationDraftSnapshot => ({
    version: 1,
    savedAt: Date.now(),
    editingId,
    selectedPatientId,
    selectedLeadId,
    selectedCaseId,
    currentStep,
    discovery,
    careNeeds,
    careSchedule,
    matchPreferences,
    personalData,
    diagnoses,
    fallHistory,
    assistiveDevices,
    medications,
    abemid,
    katzScale,
    contractClauses,
    leadContext,
    dataInherited,
  }), [
    abemid,
    assistiveDevices,
    careNeeds,
    careSchedule,
    contractClauses,
    currentStep,
    dataInherited,
    diagnoses,
    discovery,
    editingId,
    fallHistory,
    katzScale,
    leadContext,
    matchPreferences,
    medications,
    personalData,
    selectedCaseId,
    selectedLeadId,
    selectedPatientId,
  ])

  const persistDraftNow = useCallback(() => {
    if (!modalOpen || !draftStorageKey) return
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem(draftStorageKey, JSON.stringify(buildDraftSnapshot()))
    } catch {
      // Silent fallback: inability to persist local draft should not block flow
    }
  }, [buildDraftSnapshot, draftStorageKey, modalOpen])

  const clearDraftNow = useCallback(() => {
    if (typeof window === 'undefined') return
    const keys = new Set<string>()
    if (draftStorageKey) keys.add(draftStorageKey)
    if (editingId) keys.add(`${EVALUATION_DRAFT_STORAGE_PREFIX}:evaluation:${editingId}`)
    if (selectedCaseId) keys.add(`${EVALUATION_DRAFT_STORAGE_PREFIX}:case:${selectedCaseId}`)
    if (selectedLeadId) keys.add(`${EVALUATION_DRAFT_STORAGE_PREFIX}:lead:${selectedLeadId}`)
    if (selectedPatientId) keys.add(`${EVALUATION_DRAFT_STORAGE_PREFIX}:patient:${selectedPatientId}`)
    keys.forEach((key) => {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Silent
      }
    })
  }, [draftStorageKey, editingId, selectedCaseId, selectedLeadId, selectedPatientId])

  const completedSteps = useMemo(() => {
    const steps: number[] = []
    if (discovery.triggerEvent || discovery.currentCareScenario) steps.push(1)
    if (personalData.fullName) steps.push(2)
    const totalDiagnoses = Object.values(diagnoses).flat().length
    if (totalDiagnoses > 0 || fallHistory) steps.push(3)
    if (Object.values(abemid).some((v) => v) || Object.values(katzScale).some((v) => v)) steps.push(4)
    if (Object.values(contractClauses).some((v) => v)) steps.push(5)
    if (careNeeds.careType || careNeeds.services.length > 0) steps.push(6)
    if (matchPreferences.preferredGender || matchPreferences.requirements.length > 0) steps.push(7)
    // Confirmation step never pre-marks as complete
    return steps
  }, [discovery, careNeeds, matchPreferences, personalData, diagnoses, fallHistory, abemid, katzScale, contractClauses])

  const diagnosisCategories = useMemo(
    () => buildDiagnosisCategories(escalationRules),
    [escalationRules]
  )

  const diagnosisLabelMap = useMemo(() => {
    const labelMap = new Map<string, { label: string; categoryLabel: string }>()
    for (const category of diagnosisCategories) {
      for (const item of category.items) {
        labelMap.set(item.code, {
          label: item.label,
          categoryLabel: category.label,
        })
      }
    }
    return labelMap
  }, [diagnosisCategories])

  // ─── Data Fetching ──────────────────────────────────────────────

  const fetchEvaluations = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson<EvaluationItem[]>('/api/evaluations')
      setEvaluations(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao buscar avaliações')
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchPatients = useCallback(async () => {
    if (!isAdmin) return
    try {
      const data = await fetchJson<Patient[]>('/api/patients')
      setPatients(data)
    } catch { /* silent */ }
  }, [isAdmin])

  const fetchServiceTypes = useCallback(async () => {
    try {
      const data = await fetchJson<ServiceType[]>('/api/service-types?active=true')
      setServiceTypes(data)
    } catch { /* silent */ }
  }, [])

  const fetchEscalationRules = useCallback(async () => {
    setEscalationRulesLoading(true)
    setEscalationRulesError('')
    try {
      const data = await fetchJson<EscalationRule[]>('/api/escalation')
      setEscalationRules(data)
    } catch {
      setEscalationRules([])
      setEscalationRulesError('Erro ao carregar regras do escalonamento')
    } finally {
      setEscalationRulesLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchEvaluations()
    fetchPatients()
    fetchServiceTypes()
    fetchEscalationRules()
  }, [fetchEvaluations, fetchPatients, fetchServiceTypes, fetchEscalationRules])

  useEffect(() => {
    if (escalationRules.length === 0) return
    setDiagnoses((prev) => sanitizeDiagnosesWithRules(prev, escalationRules))
  }, [escalationRules])

  useEffect(() => {
    if (!modalOpen) {
      restoredDraftKeysRef.current.clear()
    }
  }, [modalOpen])

  useEffect(() => {
    if (!modalOpen || !draftStorageKey) return
    if (restoredDraftKeysRef.current.has(draftStorageKey)) return
    restoredDraftKeysRef.current.add(draftStorageKey)
    if (typeof window === 'undefined') return

    try {
      const raw = window.localStorage.getItem(draftStorageKey)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<EvaluationDraftSnapshot>
      if (parsed.version !== 1) return

      const savedStep = Number(parsed.currentStep || 1)
      const matchStep = 7

      if (typeof parsed.editingId === 'string' && parsed.editingId) setEditingId(parsed.editingId)
      setSelectedPatientId(typeof parsed.selectedPatientId === 'string' ? parsed.selectedPatientId : '')
      setSelectedLeadId(typeof parsed.selectedLeadId === 'string' ? parsed.selectedLeadId : '')
      setSelectedCaseId(typeof parsed.selectedCaseId === 'string' ? parsed.selectedCaseId : '')
      setCurrentStep(Math.min(Math.max(savedStep, 1), totalSteps))
      setDiscovery({ ...defaultDiscovery, ...(parsed.discovery || {}) })
      const normalizedCareNeeds = normalizeCareNeedsData(JSON.stringify(parsed.careNeeds || defaultCareNeeds))
      setCareNeeds(normalizedCareNeeds)
      setCareSchedule(
        normalizeCareScheduleData(
          JSON.stringify(parsed.careSchedule || defaultCareSchedule),
          normalizedCareNeeds.careType,
          normalizedCareNeeds.services,
        )
      )
      setMatchPreferences(
        normalizeMatchPreferences(JSON.stringify(parsed.matchPreferences || defaultMatchPreferences), savedStep, matchStep)
      )
      const parsedPersonalData = { ...defaultPersonalData, ...(parsed.personalData || {}) }
      setPersonalData({
        ...parsedPersonalData,
        cpf: formatCpf(parsedPersonalData.cpf),
        phone: formatPhoneBR(parsedPersonalData.phone),
        emergencyPhone: formatPhoneBR(parsedPersonalData.emergencyPhone),
      })
      setDiagnoses(
        escalationRules.length > 0
          ? sanitizeDiagnosesWithRules(
              { ...defaultDiagnoses, ...(parsed.diagnoses || {}) },
              escalationRules
            )
          : { ...defaultDiagnoses, ...(parsed.diagnoses || {}) }
      )
      setFallHistory(typeof parsed.fallHistory === 'string' ? parsed.fallHistory : '')
      setAssistiveDevices(Array.isArray(parsed.assistiveDevices) ? parsed.assistiveDevices : [])
      setMedications({ ...defaultMedications, ...(parsed.medications || {}) })
      setAbemid({ ...defaultAbemid, ...(parsed.abemid || {}) })
      setKatzScale({ ...defaultKatzScale, ...(parsed.katzScale || {}) })
      setContractClauses({ ...defaultContractClauses, ...(parsed.contractClauses || {}) })
      setLeadContext(parsed.leadContext ? (parsed.leadContext as LeadContext) : null)
      setDataInherited(Boolean(parsed.dataInherited))
    } catch {
      // Silent fallback: invalid local draft must not break the form
    }
  }, [draftStorageKey, escalationRules, modalOpen, totalSteps])

  useEffect(() => {
    if (!modalOpen || !draftStorageKey) return
    if (typeof window === 'undefined') return
    const timeout = window.setTimeout(() => {
      persistDraftNow()
    }, 450)
    return () => window.clearTimeout(timeout)
  }, [draftStorageKey, modalOpen, persistDraftNow])

  useEffect(() => {
    if (!modalOpen) return
    if (typeof window === 'undefined') return

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistDraftNow()
      }
    }
    const handlePageHide = () => {
      persistDraftNow()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [modalOpen, persistDraftNow])

  useEffect(() => {
    if (!modalOpen) return
    const frame = window.requestAnimationFrame(() => {
      if (stepContentScrollRef.current) {
        stepContentScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [currentStep, modalOpen])

  // ─── Pre-populate from patientId / leadId query param ──────────

  const searchParams = useSearchParams()

  useEffect(() => {
    const patientIdParam = searchParams.get('patientId')
    const leadIdParam = searchParams.get('leadId')
    const caseIdParam = searchParams.get('caseId')
    const standaloneParam = searchParams.get('standalone')
    const queryKey = `${patientIdParam || ''}:${leadIdParam || ''}:${caseIdParam || ''}:${standaloneParam || ''}`

    if (!patientIdParam && !leadIdParam && !caseIdParam && standaloneParam !== '1') return
    if (initializedQueryRef.current === queryKey) return
    if (patientIdParam && patients.length === 0) return

    initializedQueryRef.current = queryKey

    if (standaloneParam === '1' && !patientIdParam && !leadIdParam && !caseIdParam) {
      openNew()
      return
    }

    resetForm()
    setModalOpen(true)

    if (caseIdParam) {
      setSelectedCaseId(caseIdParam)
      fetchCaseData(caseIdParam)
      return
    }

    if (leadIdParam) {
      setSelectedLeadId(leadIdParam)
      fetchLeadData(leadIdParam)
    }

    if (patientIdParam) {
      setSelectedPatientId(patientIdParam)
      fetchPatientData(patientIdParam)
    }
  }, [searchParams, patients]) // eslint-disable-line react-hooks/exhaustive-deps

  function getLeadPersonalDataPrefill(lead: LeadContext): Partial<PersonalDataData> {
    return {
      fullName: lead.relationship === 'proprio' ? (lead.requesterName || '') : '',
      cpf: lead.relationship === 'proprio' ? formatCpf(lead.requesterCpf || '') : '',
      age: lead.patientAge != null ? String(lead.patientAge) : '',
      phone: lead.relationship === 'proprio' ? formatPhoneBR(lead.requesterPhone || '') : '',
      emergencyContact: lead.relationship !== 'proprio' ? (lead.requesterName || '') : '',
      emergencyPhone: lead.relationship !== 'proprio' ? formatPhoneBR(lead.requesterPhone || '') : '',
    }
  }

  function prefillFromLead(lead: LeadContext) {
    setLeadContext(lead)
    setSelectedLeadId(String(lead.id))

    const healthConditionMap: Record<string, string> = {
      locomotion: 'Piora na mobilidade',
      post_op: 'Pós-Cirúrgico',
      chronic: 'Diagnóstico novo',
      dementia: 'Piora cognitiva',
      bedridden: 'Piora na mobilidade',
      other: '',
    }

    setDiscovery(prev => ({
      ...prev,
      triggerEvent: prev.triggerEvent || healthConditionMap[lead.healthCondition || ''] || '',
      urgency: prev.urgency || (lead.urgency === 'urgente' ? 'CRITICA' : lead.urgency === 'alta' ? 'ALTA' : lead.urgency ? 'MODERADA' : ''),
    }))

    setPersonalData(prev => ({
      ...prev,
      fullName: prev.fullName || getLeadPersonalDataPrefill(lead).fullName || '',
      cpf: prev.cpf || getLeadPersonalDataPrefill(lead).cpf || '',
      age: prev.age || getLeadPersonalDataPrefill(lead).age || '',
      phone: prev.phone || getLeadPersonalDataPrefill(lead).phone || '',
      emergencyContact: prev.emergencyContact || getLeadPersonalDataPrefill(lead).emergencyContact || '',
      emergencyPhone: prev.emergencyPhone || getLeadPersonalDataPrefill(lead).emergencyPhone || '',
    }))
  }

  async function fetchCaseData(caseId: string) {
    try {
      const caseData = await fetchJson<EvaluationCaseContext>(`/api/evaluation-cases/${caseId}`)
      setSelectedCaseId(String(caseData.id))

      if (caseData.evaluation?.id) {
        const evaluation = await fetchJson<EvaluationItem>(`/api/evaluations/${caseData.evaluation.id}`)
        openExisting(evaluation)
        setSelectedCaseId(String(caseData.id))
        return
      }

      if (caseData.lead) {
        prefillFromLead({
          ...caseData.lead,
          id: String(caseData.lead.id),
          patientId: caseData.patient?.id ? String(caseData.patient.id) : caseData.lead.patientId || null,
        })
      }

      if (caseData.patient?.id) {
        setSelectedPatientId(String(caseData.patient.id))
        fetchPatientData(String(caseData.patient.id))
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao carregar caso de avaliação')
    }
  }

  async function fetchLeadData(leadId: string) {
    if (!isAdmin) return
    try {
      const lead = await fetchJson<LeadContext>(`/api/leads/${leadId}`)
      if (lead) {
        prefillFromLead(lead)
        if (lead.patientId) {
          setSelectedPatientId(String(lead.patientId))
          fetchPatientData(String(lead.patientId))
        }
      }
    } catch {
      // Silent - manual evaluation flow can continue sem lead carregado
    }
  }

  async function fetchPatientData(patientId: string) {
    try {
      const patient = await fetchJson<any>(`/api/patients/${patientId}`)
      if (patient) {
        const contactSnapshot = patient.contactSnapshot || null
        // Pre-fill personalData from patient data (inherited - read-only for inherited fields)
        setPersonalData(prev => ({
          ...prev,
          fullName: patient.name || '',
          phone: formatPhoneBR(contactSnapshot?.patientPhone || patient.phone || ''),
          address: patient.address ? `${patient.address}${patient.neighborhood ? ', ' + patient.neighborhood : ''}, ${formatPatientCityLabel(patient.city, patient.state) || ''}` : '',
          age: patient.birthDate ? String(Math.floor((Date.now() - new Date(patient.birthDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000))) : '',
          emergencyContact: prev.emergencyContact || contactSnapshot?.caseContactName || patient.emergencyContact || '',
          emergencyPhone: prev.emergencyPhone || formatPhoneBR(contactSnapshot?.caseContactPhone || patient.emergencyPhone || ''),
        }))
        setDataInherited(true)

        // Check if there's a lead request to get discovery data
        if (!isAdmin) return
        try {
          const leads = await fetchJson<any[]>(`/api/leads`)
          const lead = leads.find((l: any) => String(l.patientId) === patientId)
          if (lead) {
            prefillFromLead({
              id: String(lead.id),
              relationship: lead.relationship,
              requesterName: lead.requesterName,
              requesterPhone: lead.requesterPhone,
              requesterEmail: lead.requesterEmail,
              requesterCpf: lead.requesterCpf,
              patientCity: lead.patientCity,
              patientAge: lead.patientAge,
              healthCondition: lead.healthCondition,
              careType: lead.careType,
              urgency: lead.urgency,
              patientId: lead.patientId ? String(lead.patientId) : null,
            })
          }
        } catch {
          // Silent - just don't pre-populate lead data
        }
      }
    } catch {
      // Silent - just don't pre-populate
    }
  }

  async function ensurePatientOperationalLink(): Promise<string | null> {
    if (selectedPatientId) {
      if (selectedLeadId) {
        try {
          await fetchMutation('/api/evaluations/bootstrap-patient', 'POST', {
            existingPatientId: Number(selectedPatientId),
            leadId: Number(selectedLeadId),
            fullName: personalData.fullName,
            cpf: personalData.cpf,
            phone: personalData.phone,
            address: personalData.address,
            emergencyContact: personalData.emergencyContact,
            emergencyPhone: personalData.emergencyPhone,
          })
        } catch (err: unknown) {
          setFormError(err instanceof Error ? err.message : 'Erro ao vincular lead ao paciente operacional')
          return null
        }
      }
      return selectedPatientId
    }

    if (!personalData.fullName.trim()) {
      setFormError('Preencha o nome completo para criar o paciente operacional do caso.')
      return null
    }

    try {
      const patient = await fetchMutation<Patient>('/api/evaluations/bootstrap-patient', 'POST', {
        leadId: selectedLeadId ? Number(selectedLeadId) : undefined,
        fullName: personalData.fullName,
        cpf: personalData.cpf,
        phone: personalData.phone,
        address: personalData.address,
        emergencyContact: personalData.emergencyContact,
        emergencyPhone: personalData.emergencyPhone,
      })
      const patientId = String(patient.id)
      setSelectedPatientId(patientId)
      return patientId
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erro ao criar o paciente operacional do caso')
      return null
    }
  }

  // ─── Escalation Check ──────────────────────────────────────────

  const checkEscalation = useCallback(async () => {
    const allCodes = [
      ...Object.values(diagnoses).flat(),
      ...Object.values(abemid).filter((v) => v),
    ]
    if (allCodes.length === 0) {
      setEscalationAlert(null)
      return
    }
    try {
      const data = await fetchMutation<{ recommendedType?: string; recommendedProfType?: string }>('/api/escalation/check', 'POST', { conditions: allCodes })
      const recommendedType = data.recommendedType || data.recommendedProfType || null
      if (recommendedType) {
        setEscalationAlert(getProfLabel(recommendedType))
      } else {
        setEscalationAlert(null)
      }
    } catch { /* silent */ }
  }, [diagnoses, abemid])

  useEffect(() => {
    if (currentStep === 3 || currentStep === 4) {
      checkEscalation()
    }
  }, [currentStep, diagnoses, abemid, checkEscalation])

  // ─── Form Operations ───────────────────────────────────────────

  function resetForm() {
    setDiscovery({ ...defaultDiscovery })
    setCareNeeds({ ...defaultCareNeeds })
    setCareSchedule({ ...defaultCareSchedule })
    setMatchPreferences({ ...defaultMatchPreferences })
    setPersonalData({ ...defaultPersonalData })
    setDiagnoses({ ...defaultDiagnoses })
    setFallHistory('')
    setAssistiveDevices([])
    setMedications({ ...defaultMedications })
    setAbemid({ ...defaultAbemid })
    setKatzScale({ ...defaultKatzScale })
    setContractClauses({ ...defaultContractClauses })
    setSelectedPatientId('')
    setSelectedLeadId('')
    setSelectedCaseId('')
    setLeadContext(null)
    setCurrentStep(1)
    setEditingId(null)
    setFormError('')
    setEscalationAlert(null)
    setDataInherited(false)
  }

  function closeEvaluationModal() {
    persistDraftNow()
    setModalOpen(false)
    resetForm()
    fetchEvaluations()
  }

  function openNew() {
    resetForm()
    setModalOpen(true)
  }

  function openExisting(evaluation: EvaluationItem) {
    const savedStep = evaluation.currentStep || 1
      const matchStep = 7
    const parsedPersonalData = parseJSON(evaluation.personalData, defaultPersonalData)

    setEditingId(evaluation.id)
    setSelectedPatientId(String(evaluation.patientId))
    setSelectedLeadId('')
    setSelectedCaseId(evaluation.evaluationCase?.id ? String(evaluation.evaluationCase.id) : '')
    setLeadContext(null)
    setDiscovery(parseJSON(evaluation.discovery, defaultDiscovery))
    const normalizedCareNeeds = normalizeCareNeedsData(evaluation.careNeeds)
    setCareNeeds(normalizedCareNeeds)
    setCareSchedule(
      normalizeCareScheduleData(
        evaluation.careSchedule,
        normalizedCareNeeds.careType,
        normalizedCareNeeds.services,
      )
    )
    setMatchPreferences(normalizeMatchPreferences(evaluation.matchPreferences, savedStep, matchStep))
    setPersonalData({
      ...parsedPersonalData,
      cpf: formatCpf(parsedPersonalData.cpf),
      phone: formatPhoneBR(parsedPersonalData.phone),
      emergencyPhone: formatPhoneBR(parsedPersonalData.emergencyPhone),
    })
    setDiagnoses(
      escalationRules.length > 0
        ? sanitizeDiagnosesWithRules(parseJSON(evaluation.diagnoses, defaultDiagnoses), escalationRules)
        : parseJSON(evaluation.diagnoses, defaultDiagnoses)
    )
    setFallHistory(evaluation.fallHistory || '')
    setAssistiveDevices(parseJSON(evaluation.assistiveDevices, []))
    setMedications(parseJSON(evaluation.medications, defaultMedications))
    setAbemid(parseJSON(evaluation.abemid, defaultAbemid))
    setKatzScale(parseJSON(evaluation.katzScale, defaultKatzScale))
    setContractClauses(parseJSON(evaluation.contractClauses, defaultContractClauses))
    // Map old step numbers to new (best effort)
    setCurrentStep(Math.min(savedStep, totalSteps))
    setFormError('')
    setEscalationAlert(null)
    setDataInherited(false)
    setModalOpen(true)
  }

  function buildPayload(status?: string, patientIdOverride?: string) {
    // Calculate risk level from Katz
    const katzLevel = calculateKatzLevel(katzScale)
    let riskLevel: string | null = null
    if (katzLevel === 'DEPENDENCIA_TOTAL') riskLevel = 'CRITICO'
    else if (katzLevel === 'DEPENDENCIA_PARCIAL') riskLevel = 'ALTO'
    else if (katzLevel === 'INDEPENDENTE') riskLevel = 'BAIXO'

    const resolvedPatientId = patientIdOverride || selectedPatientId

    const normalizedCareType = normalizeCareType(careNeeds.careType) || ''
    const hasShiftComponent =
      normalizedCareType === CARE_TYPE.PLANTAO || normalizedCareType === CARE_TYPE.HIBRIDO
    const persistedCareSchedule = buildPersistedCareSchedule(normalizedCareType, careSchedule)

    return {
      patientId: Number(resolvedPatientId),
      evaluationCaseId: selectedCaseId ? Number(selectedCaseId) : undefined,
      leadId: selectedLeadId ? Number(selectedLeadId) : undefined,
      status: status || 'EM_ANDAMENTO',
      currentStep,
      discovery: JSON.stringify(discovery),
      personalData: JSON.stringify(personalData),
      diagnoses: JSON.stringify(diagnoses),
      fallHistory,
      assistiveDevices: JSON.stringify(assistiveDevices),
      medications: JSON.stringify(medications),
      abemid: JSON.stringify(abemid),
      katzScale: JSON.stringify(katzScale),
      contractClauses: JSON.stringify(contractClauses),
      careNeeds: JSON.stringify({
        ...careNeeds,
        careType: normalizedCareType,
        ...(hasShiftComponent
          ? deriveLegacyCareNeedsFields(careSchedule.days)
          : { shiftType: '', hoursPerDay: 0, shiftsPerMonth: 0 }),
        services:
          normalizedCareType === CARE_TYPE.SERVICO || normalizedCareType === CARE_TYPE.HIBRIDO
            ? careNeeds.services
            : [],
        additionalServices:
          normalizedCareType === CARE_TYPE.PLANTAO || normalizedCareType === CARE_TYPE.HIBRIDO
            ? careNeeds.additionalServices
            : [],
      }),
      careSchedule: JSON.stringify(persistedCareSchedule),
      matchPreferences: JSON.stringify(matchPreferences),
      riskLevel,
      // legacy fields
      clinicalCondition: discovery.triggerEvent || '',
      serviceType: normalizedCareType || '',
    }
  }

  async function saveProgress(nextStep?: number, status?: string, patientIdOverride?: string) {
    setSaving(true)
    setFormError('')
    try {
      const resolvedPatientId = patientIdOverride || selectedPatientId
      const payload = buildPayload(status, resolvedPatientId)
      if (nextStep) payload.currentStep = nextStep

      let saved: { id: string | number }
      if (editingId) {
        saved = await fetchMutation<{ id: string | number }>(`/api/evaluations/${editingId}`, 'PUT', payload)
      } else {
        if (!resolvedPatientId) {
          setFormError('Selecione um paciente para continuar.')
          setSaving(false)
          return false
        }
        saved = await fetchMutation<{ id: string | number }>('/api/evaluations', 'POST', payload)
      }

      if (!editingId) setEditingId(String(saved.id))
      return true
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar avaliação')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleNext() {
    // Step 1 validation
    if (currentStep === 1) {
      if (!selectedPatientId) {
        setCurrentStep(2)
        setFormError('')
        return
      }
    }

    let ensuredPatientId: string | null = null

    if (!editingId && currentStep === 2) {
      ensuredPatientId = await ensurePatientOperationalLink()
      if (!ensuredPatientId) {
        return
      }
    }

    // CareNeeds validation (step 6 for admin, step 5 for avaliador)
    const careNeedsStep = 6
    if (currentStep === careNeedsStep) {
      const normalizedCareType = normalizeCareType(careNeeds.careType)
      const hasShiftComponent =
        normalizedCareType === CARE_TYPE.PLANTAO || normalizedCareType === CARE_TYPE.HIBRIDO
      const hasServiceComponent =
        normalizedCareType === CARE_TYPE.SERVICO || normalizedCareType === CARE_TYPE.HIBRIDO
      const validServiceDays = careSchedule.serviceDays.filter(
        (slot) => slot.start && slot.end && slot.serviceCode
      )

      if (!normalizedCareType) {
        setFormError('Selecione o tipo de atendimento (Plantão, Serviço ou Híbrido).')
        return
      }
      if (!careSchedule.startDate) {
        setFormError('Informe a data de início do atendimento.')
        return
      }
      if (!careSchedule.isIndefinite && !careSchedule.endDate) {
        setFormError('Informe a data de término ou marque o atendimento como indefinido.')
        return
      }
      if (
        careSchedule.startDate &&
        careSchedule.endDate &&
        !careSchedule.isIndefinite &&
        careSchedule.endDate < careSchedule.startDate
      ) {
        setFormError('A data de término não pode ser anterior à data de início.')
        return
      }
      if (hasShiftComponent && careSchedule.days.length === 0) {
        setFormError('Configure a agenda semanal com pelo menos 1 dia de atendimento.')
        return
      }
      if (hasServiceComponent && careNeeds.services.length === 0) {
        setFormError('Selecione pelo menos 1 serviço específico.')
        return
      }
      if (hasServiceComponent && validServiceDays.length === 0) {
        setFormError('Configure ao menos 1 janela de serviço com horário e serviço definido.')
        return
      }
    }
    const nextStep = currentStep + 1
    const ok = await saveProgress(nextStep, undefined, ensuredPatientId ?? undefined)
    if (ok) {
      setCurrentStep(nextStep)
      setFormError('')
    }
  }

  function handleBack() {
    if (currentStep > 1) setCurrentStep(currentStep - 1)
  }

  async function handleFinish() {
    // Guardrails: check critical fields before finishing
    const missing: string[] = []
    let ensuredPatientId: string | null = null

    if (!selectedPatientId) {
      ensuredPatientId = await ensurePatientOperationalLink()
      if (!ensuredPatientId) return
    }
    if (!personalData.fullName) missing.push('Nome do paciente')
    if (!careNeeds.careType) missing.push('Tipo de atendimento')
    if (!careSchedule.startDate) missing.push('Data de início do atendimento')
    if (!careSchedule.isIndefinite && !careSchedule.endDate) missing.push('Data de término ou atendimento indefinido')
    if (!Object.values(abemid).some(v => v)) missing.push('ABEMID (ao menos 1 campo)')

    if (missing.length > 0) {
      setFormError(`Campos obrigatórios não preenchidos: ${missing.join(', ')}. Volte às etapas anteriores para completar.`)
      return
    }

    const ok = await saveProgress(currentStep, 'CONCLUIDA', ensuredPatientId ?? undefined)
    if (ok) {
      clearDraftNow()
      setModalOpen(false)
      resetForm()
      fetchEvaluations()
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Tem certeza que deseja excluir esta avaliação?')) return
    try {
      await fetchMutation(`/api/evaluations/${id}`, 'DELETE')
      fetchEvaluations()
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Erro ao excluir avaliação')
    }
  }

  // ─── Toggle helpers ─────────────────────────────────────────────

  function toggleDiagnosis(catKey: keyof DiagnosesData, code: string) {
    setDiagnoses((prev) => {
      const arr = prev[catKey]
      const next = arr.includes(code) ? arr.filter((c) => c !== code) : [...arr, code]
      return { ...prev, [catKey]: next }
    })
  }

  function toggleFear(fear: string) {
    setDiscovery((prev) => {
      const next = prev.fears.includes(fear) ? prev.fears.filter((f) => f !== fear) : [...prev.fears, fear]
      return { ...prev, fears: next }
    })
  }

  function toggleDevice(device: string) {
    setAssistiveDevices((prev) =>
      prev.includes(device) ? prev.filter((d) => d !== device) : [...prev, device]
    )
  }

  function toggleCatalogService(serviceType: ServiceType, category: ServiceSelection['category']) {
    const removingService =
      category === SERVICE_CATEGORY.SERVICO &&
      careNeeds.services.some((item) => item.code === serviceType.code)

    setCareNeeds((prev) => {
      const targetKey = category === SERVICE_CATEGORY.SERVICO ? 'services' : 'additionalServices'
      const currentItems = prev[targetKey]
      const exists = currentItems.some((item) => item.code === serviceType.code)
      const nextItems = exists
        ? currentItems.filter((item) => item.code !== serviceType.code)
        : [...currentItems, buildServiceSelectionFromCatalog(serviceType, category)]

      return { ...prev, [targetKey]: nextItems }
    })

    if (category === SERVICE_CATEGORY.SERVICO) {
      setCareSchedule((prev) => ({
        ...prev,
        serviceDays: removingService
          ? prev.serviceDays.filter((slot) => slot.serviceCode !== serviceType.code)
          : prev.serviceDays,
      }))
    }
  }

  function toggleRequirement(req: string) {
    setMatchPreferences(prev => {
      const next = prev.requirements.includes(req) ? prev.requirements.filter(r => r !== req) : [...prev.requirements, req]
      return { ...prev, requirements: next }
    })
  }

  function toggleAvoidTrait(trait: string) {
    setMatchPreferences(prev => {
      const next = prev.avoidTraits.includes(trait) ? prev.avoidTraits.filter(t => t !== trait) : [...prev.avoidTraits, trait]
      return { ...prev, avoidTraits: next }
    })
  }

  function toggleShiftScheduleDay(day: number) {
    setCareSchedule(prev => {
      const existing = prev.days.some(d => d.day === day)
      if (existing) {
        return { ...prev, days: prev.days.filter(d => d.day !== day) }
      }
      const start = '07:00'
      const end = '19:00'
      const hours = calculateHoursBetween(start, end)
      return { ...prev, days: sortScheduleDays([...prev.days, { day, start, end, hours }]) }
    })
  }

  function toggleServiceScheduleDay(day: number) {
    setCareSchedule(prev => {
      const existing = prev.serviceDays.some(d => d.day === day)
      if (existing) {
        return { ...prev, serviceDays: prev.serviceDays.filter(d => d.day !== day) }
      }

      const defaultServiceCode = careNeeds.services[0]?.code || ''
      return {
        ...prev,
        serviceDays: sortScheduleDays([
          ...prev.serviceDays,
          { day, start: '', end: '', hours: 0, serviceCode: defaultServiceCode },
        ]) as ServiceScheduleDay[],
      }
    })
  }

  function addShiftWindow(day: number) {
    setCareSchedule(prev => {
      const start = '07:00'
      const end = '19:00'
      const hours = calculateHoursBetween(start, end)
      return { ...prev, days: sortScheduleDays([...prev.days, { day, start, end, hours }]) }
    })
  }

  function addServiceWindow(day: number) {
    setCareSchedule(prev => {
      const defaultServiceCode = careNeeds.services[0]?.code || ''
      return {
        ...prev,
        serviceDays: sortScheduleDays([
          ...prev.serviceDays,
          { day, start: '', end: '', hours: 0, serviceCode: defaultServiceCode },
        ]) as ServiceScheduleDay[],
      }
    })
  }

  function updateShiftWindow(slotIndex: number, field: 'start' | 'end', value: string) {
    setCareSchedule(prev => ({
      ...prev,
      days: prev.days.map((slot, index) => {
        if (index !== slotIndex) return slot
        const updated = { ...slot, [field]: value }
        updated.hours = updated.start && updated.end ? calculateHoursBetween(updated.start, updated.end) : 0
        return updated
      }),
    }))
  }

  function updateServiceWindow(
    slotIndex: number,
    field: 'start' | 'end' | 'serviceCode',
    value: string,
  ) {
    setCareSchedule(prev => ({
      ...prev,
      serviceDays: prev.serviceDays.map((slot, index) => {
        if (index !== slotIndex) return slot
        const updated = { ...slot, [field]: value }
        updated.hours = updated.start && updated.end ? calculateHoursBetween(updated.start, updated.end) : 0
        return updated
      }),
    }))
  }

  function removeShiftWindow(slotIndex: number) {
    setCareSchedule(prev => ({
      ...prev,
      days: prev.days.filter((_, index) => index !== slotIndex),
    }))
  }

  function removeServiceWindow(slotIndex: number) {
    setCareSchedule(prev => ({
      ...prev,
      serviceDays: prev.serviceDays.filter((_, index) => index !== slotIndex),
    }))
  }

  // ─── Katz Score Summary ─────────────────────────────────────────

  const katzSummary = useMemo(() => {
    const values = Object.values(katzScale)
    return {
      S: values.filter((v) => v === 'S').length,
      AV: values.filter((v) => v === 'AV').length,
      SEMPRE: values.filter((v) => v === 'SEMPRE').length,
    }
  }, [katzScale])

  // ─── Render Step Content ────────────────────────────────────────

  function getActualStep(displayStep: number): string {
    const stepMap: Record<number, string> = {
      1: 'discovery',
      2: 'personalData',
      3: 'diagnoses',
      4: 'abemidKatz',
      5: 'contract',
      6: 'careNeeds',
      7: 'matchPreferences',
      8: 'confirmation',
    }
    return stepMap[displayStep] || 'discovery'
  }

  function renderStepContent() {
    const step = getActualStep(currentStep)
    switch (step) {
      case 'discovery': return renderStep1()
      case 'careNeeds': return renderStep2CareNeeds()
      case 'matchPreferences': return renderStep3MatchPreferences()
      case 'personalData': return renderStep4PersonalData()
      case 'diagnoses': return renderStep5Diagnoses()
      case 'abemidKatz': return renderStep6AbemidKatz()
      case 'contract': return renderStep7Contract()
      case 'confirmation': return renderStep8Confirmation()
      default: return null
    }
  }

  // ─── Step 1: Descoberta Detalhada ─────────────────────────────

  function renderStep1() {
    const canChooseOperationalPatient = !leadContext && !selectedLeadId && !selectedCaseId

    return (
      <div className="space-y-8">
        {leadContext && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <p className="text-sm text-blue-800">
              <strong>Origem comercial vinculada.</strong> Solicitante: {leadContext.requesterName || '-'}{leadContext.relationship ? ` (${leadContext.relationship})` : ''}.
            </p>
            <p className="mt-1 text-xs text-blue-700">
              O paciente operacional será criado automaticamente quando os dados pessoais forem confirmados.
            </p>
          </div>
        )}

        {/* Patient Selection */}
        {canChooseOperationalPatient && (
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Paciente Operacional Existente
            </label>
            <select
              value={selectedPatientId}
              onChange={(e) => {
                const nextPatientId = e.target.value
                setSelectedPatientId(nextPatientId)
                if (nextPatientId) {
                  fetchPatientData(nextPatientId)
                  return
                }

                setDataInherited(false)
                if (leadContext) {
                  setPersonalData({
                    ...defaultPersonalData,
                    ...getLeadPersonalDataPrefill(leadContext),
                  })
                } else {
                  setPersonalData({ ...defaultPersonalData })
                }
              }}
              disabled={!!editingId}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:bg-slate-100 sm:text-sm"
            >
              <option value="">Criar ou vincular durante a avaliação</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500">
              Se nenhum paciente for selecionado agora, o sistema criará ou vinculará o paciente operacional quando os dados pessoais forem confirmados.
            </p>
            {dataInherited && (
              <p className="mt-2 flex items-center gap-1 text-xs text-teal-600">
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
                Dados do cadastro e lead foram herdados automaticamente
              </p>
            )}
          </div>
        )}

        {/* Evento Gatilho */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Evento Gatilho <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {TRIGGER_EVENTS.map((evt) => (
              <button
                key={evt}
                type="button"
                onClick={() => setDiscovery((p) => ({ ...p, triggerEvent: evt }))}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  discovery.triggerEvent === evt
                    ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {evt}
              </button>
            ))}
          </div>
        </div>

        {/* Cenário Atual */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Cenário Atual de Cuidado</label>
          <div className="flex flex-wrap gap-2">
            {CARE_SCENARIOS.map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => setDiscovery((p) => ({ ...p, currentCareScenario: sc }))}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  discovery.currentCareScenario === sc
                    ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>

        {/* Nível de Sobrecarga */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Nível de Sobrecarga: <span className={`font-bold ${getStressColor(discovery.stressLevel)}`}>{discovery.stressLevel} — {getStressLabel(discovery.stressLevel)}</span>
          </label>
          <div className="flex items-center gap-4">
            <span className="text-xs text-green-600 font-medium">1</span>
            <input
              type="range"
              min={1}
              max={10}
              value={discovery.stressLevel}
              onChange={(e) => setDiscovery((p) => ({ ...p, stressLevel: Number(e.target.value) }))}
              className="flex-1 accent-teal-600"
            />
            <span className="text-xs text-red-600 font-medium">10</span>
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-400">
            <span>Leve</span>
            <span>Moderada</span>
            <span>Crítica</span>
          </div>
        </div>

        {/* O que tira o sono */}
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700">O que tira o sono da família hoje?</label>
          <textarea
            value={discovery.whatKeepsAwake}
            onChange={(e) => setDiscovery((p) => ({ ...p, whatKeepsAwake: e.target.value }))}
            rows={3}
            placeholder="Descreva as principais preocupações da família..."
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm"
          />
        </div>

        {/* Sentimento de Urgência */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Sentimento de Urgência</label>
          <div className="flex flex-wrap gap-3">
            {URGENCY_LEVELS.map((u) => (
              <button
                key={u.value}
                type="button"
                onClick={() => setDiscovery((p) => ({ ...p, urgency: u.value }))}
                className={`rounded-xl border-2 px-6 py-3 text-sm font-bold transition ${
                  discovery.urgency === u.value
                    ? `${u.color} ring-2`
                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
        </div>

        {/* Motivo da Urgência */}
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700">Motivo da Urgência</label>
          <textarea
            value={discovery.urgencyReason}
            onChange={(e) => setDiscovery((p) => ({ ...p, urgencyReason: e.target.value }))}
            rows={2}
            placeholder="Explique o motivo da urgência..."
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm"
          />
        </div>

        {/* Medos e Objeções */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Medos e Objeções
            {discovery.fears.length > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-700">
                {discovery.fears.length}
              </span>
            )}
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {FEARS_OPTIONS.map((fear) => (
              <label
                key={fear}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                  discovery.fears.includes(fear)
                    ? 'border-teal-300 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={discovery.fears.includes(fear)}
                  onChange={() => toggleFear(fear)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                {fear}
              </label>
            ))}
          </div>
        </div>

        {/* Histórico com Cuidadores */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Histórico com Cuidadores</label>
          <div className="flex flex-wrap gap-2">
            {CAREGIVER_HISTORY_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDiscovery((p) => ({ ...p, caregiverHistory: opt }))}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  discovery.caregiverHistory === opt
                    ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // ─── Step 2: Necessidade de Atendimento ─────────────────────────

  function renderStep2CareNeeds() {
    const serviceCatalog = serviceTypes.filter(
      (serviceType) => normalizeServiceCategory(serviceType.category) === SERVICE_CATEGORY.SERVICO
    )
    const plantaoAdditionalCatalog = serviceTypes.filter(
      (serviceType) =>
        normalizeServiceCategory(serviceType.category) === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
    )
    const inputCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm'
    const normalizedCareType = normalizeCareType(careNeeds.careType)
    const hasShiftComponent =
      normalizedCareType === CARE_TYPE.PLANTAO || normalizedCareType === CARE_TYPE.HIBRIDO
    const hasServiceComponent =
      normalizedCareType === CARE_TYPE.SERVICO || normalizedCareType === CARE_TYPE.HIBRIDO
    const validShiftScheduleDays = careSchedule.days.filter((slot) => slot.start && slot.end)
    const validServiceScheduleDays = careSchedule.serviceDays.filter(
      (slot) => slot.start && slot.end && slot.serviceCode
    )
    const derivedShift = deriveScheduleMetrics(validShiftScheduleDays)
    const derivedService = deriveScheduleMetrics(validServiceScheduleDays)
    return (
      <div className="space-y-8">
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
          <p className="text-sm text-blue-700">
            <strong>Esta etapa é essencial.</strong> Os dados aqui alimentam diretamente a proposta comercial, a precificação e a alocação de profissionais.
          </p>
        </div>

        {/* Tipo de Atendimento */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Tipo de Atendimento <span className="text-red-500">*</span>
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setCareNeeds(p => ({ ...p, careType: CARE_TYPE.PLANTAO }))}
              className={`rounded-xl border-2 p-5 text-left transition ${
                normalizedCareType === CARE_TYPE.PLANTAO
                  ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-200'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-lg font-bold text-slate-800">Plantão</div>
              <p className="mt-1 text-xs text-slate-500">Cuidador permanece por período contínuo conforme a agenda definida</p>
            </button>
            <button
              type="button"
              onClick={() => setCareNeeds(p => ({ ...p, careType: CARE_TYPE.SERVICO }))}
              className={`rounded-xl border-2 p-5 text-left transition ${
                normalizedCareType === CARE_TYPE.SERVICO
                  ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-200'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-lg font-bold text-slate-800">Serviço</div>
              <p className="mt-1 text-xs text-slate-500">Atendimento principal em formato de serviço, com catálogo e duração operacional própria</p>
            </button>
            <button
              type="button"
              onClick={() => setCareNeeds(p => ({ ...p, careType: CARE_TYPE.HIBRIDO }))}
              className={`rounded-xl border-2 p-5 text-left transition ${
                normalizedCareType === CARE_TYPE.HIBRIDO
                  ? 'border-teal-500 bg-teal-50 ring-2 ring-teal-200'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-lg font-bold text-slate-800">Híbrido</div>
              <p className="mt-1 text-xs text-slate-500">Combina plantões contínuos com serviços pontuais em dias ou horários específicos</p>
            </button>
          </div>
        </div>

        {/* Serviços principais */}
        {hasServiceComponent && serviceCatalog.length > 0 && (
          <div>
            <label className="mb-3 block text-sm font-semibold text-slate-700">
              Serviços do Caso <span className="text-red-500">*</span>
              {careNeeds.services.length > 0 && (
                <span className="ml-2 inline-flex items-center rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-700">
                  {careNeeds.services.length}
                </span>
              )}
            </label>
            <div className="grid grid-cols-1 gap-3">
              {serviceCatalog.map((st) => {
                const selected = careNeeds.services.find((service) => service.code === st.code)
                return (
                  <div
                    key={st.code}
                    role="button"
                    tabIndex={0}
                    aria-pressed={Boolean(selected)}
                    onClick={() => toggleCatalogService(st, SERVICE_CATEGORY.SERVICO)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        toggleCatalogService(st, SERVICE_CATEGORY.SERVICO)
                      }
                    }}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                      selected
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selected)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() => toggleCatalogService(st, SERVICE_CATEGORY.SERVICO)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <div className="flex-1">
                      <div className="font-medium">{st.name}</div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        Duração padrão: {defaultDurationHoursForServiceType(st)}h
                        {st.allowedProfessionalTypes.length > 0 && ` · Executa: ${st.allowedProfessionalTypes.join(', ')}`}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Serviços adicionais de plantão */}
        {hasShiftComponent && plantaoAdditionalCatalog.length > 0 && (
          <div>
            <label className="mb-3 block text-sm font-semibold text-slate-700">
              Serviços Adicionais de Plantão
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plantaoAdditionalCatalog.map((st) => {
                const selected = careNeeds.additionalServices.some((service) => service.code === st.code)
                return (
                  <label
                    key={st.code}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                      selected
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleCatalogService(st, SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <span className="flex-1">{st.name}</span>
                    <span className="text-[11px] text-slate-500">{serviceCategoryLabel(st.category)}</span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {/* Agenda Semanal — para ambos os tipos */}
        {careNeeds.careType && (
          <div className="space-y-5">
            <label className="mb-3 block text-sm font-semibold text-slate-700">
              Agenda Semanal
            </label>
            <p className="text-sm text-slate-500">
              Defina a vigência do plano de cuidado e monte a agenda de plantões e/ou serviços que será usada depois na proposta e na alocação.
            </p>
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Data de inicio <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={careSchedule.startDate}
                    onChange={(e) =>
                      setCareSchedule((prev) => {
                        const startDate = e.target.value
                        const shouldClearEnd = Boolean(prev.endDate && startDate && prev.endDate < startDate)

                        return {
                          ...prev,
                          startDate,
                          endDate: shouldClearEnd ? '' : prev.endDate,
                        }
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Data de termino {!careSchedule.isIndefinite && <span className="text-red-500">*</span>}
                  </label>
                  <input
                    type="date"
                    value={careSchedule.endDate}
                    min={careSchedule.startDate || undefined}
                    disabled={careSchedule.isIndefinite}
                    onChange={(e) => setCareSchedule((prev) => ({ ...prev, endDate: e.target.value }))}
                    className={`${inputCls} disabled:bg-slate-100 disabled:text-slate-400`}
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={careSchedule.isIndefinite}
                    onChange={(e) =>
                      setCareSchedule((prev) => ({
                        ...prev,
                        isIndefinite: e.target.checked,
                        endDate: e.target.checked ? '' : prev.endDate,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Atendimento por periodo indefinido
                </label>
              </div>
            </div>

            {hasShiftComponent && (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-700">
                    Agenda de Plantão <span className="text-red-500">*</span>
                  </p>
                  <p className="mb-3 text-xs text-slate-500">
                    Use esta agenda para os períodos contínuos do cuidador ou técnico.
                  </p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                    {DAY_NAMES.map((name, idx) => {
                      const isSelected = careSchedule.days.some((d) => d.day === idx)
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleShiftScheduleDay(idx)}
                          className={`flex h-11 w-full items-center justify-center rounded-xl border-2 text-sm font-bold transition ${
                            isSelected
                              ? 'border-teal-500 bg-teal-600 text-white'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                          }`}
                        >
                          {name}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {careSchedule.days.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                    <p className="mb-3 text-sm font-semibold text-slate-600">Horários de plantão por dia:</p>
                    <div className="space-y-4">
                      {DAY_NAMES.map((dayName, dayIndex) => {
                        const daySlots = careSchedule.days
                          .map((slot, index) => ({ slot, index }))
                          .filter(({ slot }) => slot.day === dayIndex)
                        if (daySlots.length === 0) return null

                        return (
                          <div key={dayIndex} className="rounded-2xl border border-slate-200 bg-white p-4">
                            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-semibold text-slate-700">{dayName}</p>
                                <p className="text-xs text-slate-500">
                                  {daySlots.length} {daySlots.length === 1 ? 'janela' : 'janelas'} configuradas
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => addShiftWindow(dayIndex)}
                                className="w-full rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-700 transition hover:border-teal-300 hover:bg-teal-100 sm:w-auto"
                              >
                                Adicionar janela
                              </button>
                            </div>
                            <div className="space-y-3.5">
                              {daySlots.map(({ slot, index: slotIndex }) => (
                                <div
                                  key={`${slot.day}-${slot.start}-${slot.end}-${slotIndex}`}
                                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                                >
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        Inicio
                                      </label>
                                      <input
                                        type="time"
                                        value={slot.start}
                                        onChange={(e) => updateShiftWindow(slotIndex, 'start', e.target.value)}
                                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                                      />
                                    </div>
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        Fim
                                      </label>
                                      <input
                                        type="time"
                                        value={slot.end}
                                        onChange={(e) => updateShiftWindow(slotIndex, 'end', e.target.value)}
                                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                                      />
                                    </div>
                                    <div className="flex items-center gap-2 sm:justify-between lg:flex-col lg:items-stretch">
                                      <div className="rounded-lg bg-white px-3 py-2 text-center text-xs font-semibold text-slate-500">
                                        {slot.start && slot.end ? `${slot.hours}h` : '--'}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => removeShiftWindow(slotIndex)}
                                        className="flex-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100 lg:w-full"
                                      >
                                        Remover
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {hasServiceComponent && (
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-700">
                    Agenda de Serviços <span className="text-red-500">*</span>
                  </p>
                  <p className="mb-3 text-xs text-slate-500">
                    Cada janela representa um serviço recorrente do plano. Se houver mais de um serviço no mesmo dia, adicione janelas separadas.
                  </p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                    {DAY_NAMES.map((name, idx) => {
                      const isSelected = careSchedule.serviceDays.some((d) => d.day === idx)
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={careNeeds.services.length === 0}
                          onClick={() => toggleServiceScheduleDay(idx)}
                          className={`flex h-11 w-full items-center justify-center rounded-xl border-2 text-sm font-bold transition ${
                            isSelected
                              ? 'border-teal-500 bg-teal-600 text-white'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                          } ${careNeeds.services.length === 0 ? 'cursor-not-allowed opacity-50' : ''}`}
                        >
                          {name}
                        </button>
                      )
                    })}
                  </div>
                  {careNeeds.services.length === 0 && (
                    <p className="mt-2 text-xs text-amber-600">
                      Selecione primeiro pelo menos um serviço do caso para montar a agenda de serviços.
                    </p>
                  )}
                </div>

                {careSchedule.serviceDays.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                    <p className="mb-3 text-sm font-semibold text-slate-600">Janelas de serviço por dia:</p>
                    <div className="space-y-4">
                      {DAY_NAMES.map((dayName, dayIndex) => {
                        const daySlots = careSchedule.serviceDays
                          .map((slot, index) => ({ slot, index }))
                          .filter(({ slot }) => slot.day === dayIndex)
                        if (daySlots.length === 0) return null

                        return (
                          <div key={dayIndex} className="rounded-2xl border border-slate-200 bg-white p-4">
                            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-semibold text-slate-700">{dayName}</p>
                                <p className="text-xs text-slate-500">
                                  {daySlots.length} {daySlots.length === 1 ? 'serviço recorrente' : 'serviços recorrentes'} configurados
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => addServiceWindow(dayIndex)}
                                className="w-full rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-700 transition hover:border-teal-300 hover:bg-teal-100 sm:w-auto"
                              >
                                Adicionar serviço
                              </button>
                            </div>
                            <div className="space-y-3.5">
                              {daySlots.map(({ slot, index: slotIndex }) => (
                                <div
                                  key={`${slot.day}-${slot.start}-${slot.end}-${slot.serviceCode}-${slotIndex}`}
                                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                                >
                                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_auto] xl:items-end">
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        Serviço
                                      </label>
                                      <select
                                        value={slot.serviceCode}
                                        onChange={(e) => updateServiceWindow(slotIndex, 'serviceCode', e.target.value)}
                                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                                      >
                                        <option value="">Selecione...</option>
                                        {careNeeds.services.map((service) => (
                                          <option key={service.code} value={service.code}>
                                            {service.name || service.code}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        Inicio
                                      </label>
                                      <input
                                        type="time"
                                        value={slot.start}
                                        onChange={(e) => updateServiceWindow(slotIndex, 'start', e.target.value)}
                                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                                      />
                                    </div>
                                    <div>
                                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                        Fim
                                      </label>
                                      <input
                                        type="time"
                                        value={slot.end}
                                        onChange={(e) => updateServiceWindow(slotIndex, 'end', e.target.value)}
                                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                                      />
                                    </div>
                                    <div className="flex items-center gap-2 sm:justify-between xl:flex-col xl:items-stretch">
                                      <div className="rounded-lg bg-white px-3 py-2 text-center text-xs font-semibold text-slate-500">
                                        {slot.start && slot.end ? `${slot.hours}h` : '--'}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => removeServiceWindow(slotIndex)}
                                        className="flex-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100 xl:w-full"
                                      >
                                        Remover
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <UnavailableDatesEditor
              label="Datas especificas sem atendimento"
              description="Datas exatas em que o paciente nao precisa do atendimento recorrente. Essas excecoes entram no match e na auto-escala."
              dates={careSchedule.yearlyExceptions}
              onChange={(dates) =>
                setCareSchedule((prev) => ({
                  ...prev,
                  yearlyExceptions: dates,
                }))
              }
            />

            {/* Resumo automático derivado da agenda */}
            {hasShiftComponent && validShiftScheduleDays.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
                <p className="text-xs font-bold uppercase tracking-wide text-teal-600 mb-2">Resumo de Plantão</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-teal-600">Dias/Semana</p>
                    <p className="text-lg font-bold text-teal-800">{derivedShift.selectedDaysCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-teal-600">Horas/Dia (média)</p>
                    <p className="text-lg font-bold text-teal-800">{derivedShift.hoursPerDay}h</p>
                  </div>
                  <div>
                    <p className="text-xs text-teal-600">Plantões/Mês</p>
                    <p className="text-lg font-bold text-teal-800">{derivedShift.shiftsPerMonth}</p>
                  </div>
                  <div>
                    <p className="text-xs text-teal-600">Período</p>
                    <p className="text-lg font-bold text-teal-800">{derivedShift.shiftTypeLabel}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-teal-500">
                  Vigencia: {careSchedule.startDate ? formatDate(careSchedule.startDate) : '-'} - {careSchedule.isIndefinite ? 'Indefinido' : careSchedule.endDate ? formatDate(careSchedule.endDate) : '-'}
                  {derivedShift.isNight && ' — Adicional noturno será aplicado na precificação'}
                </p>
                <p className="mt-1 text-xs text-teal-500">
                  Periodo predominante: {derivedShift.shiftTypeLabel} · Total semanal: {derivedShift.totalWeeklyHours}h
                </p>
              </div>
            )}

            {hasServiceComponent && validServiceScheduleDays.length > 0 && (
              <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-purple-600 mb-2">Resumo de Serviços</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-purple-600">Dias/Semana</p>
                    <p className="text-lg font-bold text-purple-800">{derivedService.selectedDaysCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-purple-600">Janelas/Semana</p>
                    <p className="text-lg font-bold text-purple-800">{derivedService.slotsPerWeek}</p>
                  </div>
                  <div>
                    <p className="text-xs text-purple-600">Ocorrências/Mês</p>
                    <p className="text-lg font-bold text-purple-800">{derivedService.shiftsPerMonth}</p>
                  </div>
                  <div>
                    <p className="text-xs text-purple-600">Total semanal</p>
                    <p className="text-lg font-bold text-purple-800">{derivedService.totalWeeklyHours}h</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-purple-500">
                  Serviços configurados: {validServiceScheduleDays
                    .map((slot) => careNeeds.services.find((service) => service.code === slot.serviceCode)?.name || slot.serviceCode)
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Observações */}
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700">Observações sobre a Agenda</label>
          <textarea
            value={careNeeds.notes}
            onChange={(e) => setCareNeeds(p => ({ ...p, notes: e.target.value }))}
            rows={2}
            placeholder="Ex: Não precisa nos feriados, folga no Natal, férias em janeiro..."
            className={inputCls}
          />
        </div>
      </div>
    )
  }

  // ─── Step 3: Preferências de Match ──────────────────────────────

  function renderStep3MatchPreferences() {
    const inputCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm'

    return (
      <div className="space-y-8">
        <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
          <p className="text-sm text-purple-700">
            <strong>Preferências para o Match.</strong> Estes dados ajudam a encontrar o profissional ideal para o paciente.
          </p>
        </div>

        {/* Gênero Preferido */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Gênero Preferido do Profissional</label>
          <div className="grid grid-cols-3 gap-3">
            {[
              { value: 'F', label: 'Feminino', icon: '♀' },
              { value: 'M', label: 'Masculino', icon: '♂' },
              { value: 'INDIFERENTE', label: 'Indiferente', icon: '⚬' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMatchPreferences(p => ({ ...p, preferredGender: opt.value }))}
                className={`rounded-xl border-2 p-4 text-center transition ${
                  matchPreferences.preferredGender === opt.value
                    ? 'border-purple-500 bg-purple-50 ring-2 ring-purple-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="text-2xl mb-1">{opt.icon}</div>
                <div className="text-sm font-semibold text-slate-700">{opt.label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Requisitos */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Requisitos do Profissional
            {matchPreferences.requirements.length > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-purple-100 px-2 py-0.5 text-xs font-semibold text-purple-700">
                {matchPreferences.requirements.length}
              </span>
            )}
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MATCH_REQUIREMENTS.map((req) => (
              <label
                key={req}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                  matchPreferences.requirements.includes(req)
                    ? 'border-purple-300 bg-purple-50 text-purple-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={matchPreferences.requirements.includes(req)}
                  onChange={() => toggleRequirement(req)}
                  className="h-4 w-4 rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                />
                {req}
              </label>
            ))}
          </div>
        </div>

        {/* Traços a Evitar */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Traços a Evitar no Profissional
            {matchPreferences.avoidTraits.length > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                {matchPreferences.avoidTraits.length}
              </span>
            )}
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {AVOID_TRAITS.map((trait) => (
              <label
                key={trait}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                  matchPreferences.avoidTraits.includes(trait)
                    ? 'border-red-300 bg-red-50 text-red-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={matchPreferences.avoidTraits.includes(trait)}
                  onChange={() => toggleAvoidTrait(trait)}
                  className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                {trait}
              </label>
            ))}
          </div>
        </div>

        {/* Observações */}
        <div>
          <label className="mb-2 block text-sm font-semibold text-slate-700">Observações Adicionais</label>
          <textarea
            value={matchPreferences.notes}
            onChange={(e) => setMatchPreferences(p => ({ ...p, notes: e.target.value }))}
            rows={3}
            placeholder="Detalhes adicionais sobre preferências para o profissional..."
            className={inputCls}
          />
        </div>
      </div>
    )
  }

  // ─── Step 4: Dados Pessoais ─────────────────────────────────────

  function renderStep4PersonalData() {
    const inputCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm'
    const labelCls = 'mb-2 block text-sm font-semibold text-slate-700'
    const inheritedCls = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600'

    return (
      <div className="space-y-6">
        {dataInherited && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
            <p className="text-sm text-teal-700">
              <strong>Dados herdados do cadastro.</strong> Os campos cinza foram pré-preenchidos e podem ser editados se necessário.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls}>Nome Completo <span className="text-red-500">*</span></label>
            <input type="text" value={personalData.fullName} onChange={(e) => setPersonalData((p) => ({ ...p, fullName: e.target.value }))} className={dataInherited && personalData.fullName ? inheritedCls : inputCls} placeholder="Nome completo do paciente" />
          </div>
          <div>
            <label className={labelCls}>CPF</label>
            <input
              type="text"
              inputMode="numeric"
              value={personalData.cpf}
              onChange={(e) => setPersonalData((p) => ({ ...p, cpf: formatCpf(e.target.value) }))}
              className={inputCls}
              placeholder="CPF do paciente (se já confirmado)"
            />
          </div>
          <div>
            <label className={labelCls}>Idade</label>
            <input
              type="number"
              inputMode="numeric"
              value={personalData.age}
              onChange={(e) => setPersonalData((p) => ({ ...p, age: e.target.value }))}
              className={dataInherited && personalData.age ? inheritedCls : inputCls}
              placeholder="Ex: 78"
            />
          </div>
          <div>
            <label className={labelCls}>Telefone do Paciente</label>
            <input
              type="text"
              inputMode="numeric"
              value={personalData.phone}
              onChange={(e) => setPersonalData((p) => ({ ...p, phone: formatPhoneBR(e.target.value) }))}
              className={dataInherited && personalData.phone ? inheritedCls : inputCls}
              placeholder="(11) 99999-9999"
            />
          </div>
          <div>
            <label className={labelCls}>Contato Principal do Caso</label>
            <input type="text" value={personalData.emergencyContact} onChange={(e) => setPersonalData((p) => ({ ...p, emergencyContact: e.target.value }))} className={inputCls} placeholder="Nome do contato principal ou responsável principal" />
          </div>
          <div>
            <label className={labelCls}>Telefone do Contato Principal</label>
            <input
              type="text"
              inputMode="numeric"
              value={personalData.emergencyPhone}
              onChange={(e) => setPersonalData((p) => ({ ...p, emergencyPhone: formatPhoneBR(e.target.value) }))}
              className={inputCls}
              placeholder="(11) 99999-9999"
            />
          </div>
          <div>
            <label className={labelCls}>Sexo</label>
            <div className="flex gap-3">
              {[{ v: 'M', l: 'Masculino' }, { v: 'F', l: 'Feminino' }, { v: 'OUTRO', l: 'Outro' }].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setPersonalData((p) => ({ ...p, sex: opt.v }))}
                  className={`flex-1 rounded-xl border-2 py-3 text-sm font-medium transition ${
                    personalData.sex === opt.v
                      ? 'border-teal-500 bg-teal-50 text-teal-700'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-4">
            <div className="flex-1">
              <label className={labelCls}>Peso (kg)</label>
              <input
                type="number"
                inputMode="decimal"
                value={personalData.weight}
                onChange={(e) => setPersonalData((p) => ({ ...p, weight: e.target.value }))}
                className={inputCls}
                placeholder="Ex: 68"
              />
            </div>
            <div className="flex-1">
              <label className={labelCls}>Altura (cm)</label>
              <input
                type="number"
                inputMode="numeric"
                value={personalData.height}
                onChange={(e) => setPersonalData((p) => ({ ...p, height: e.target.value }))}
                className={inputCls}
                placeholder="Ex: 165"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Endereço Completo</label>
            <input type="text" value={personalData.address} onChange={(e) => setPersonalData((p) => ({ ...p, address: e.target.value }))} className={dataInherited && personalData.address ? inheritedCls : inputCls} placeholder="Rua, número, bairro, cidade - UF, CEP" />
            <p className="mt-1 text-xs text-slate-400">Usado para match de proximidade com cuidador</p>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Temperamento Predominante</label>
            <input type="text" value={personalData.temperament} onChange={(e) => setPersonalData((p) => ({ ...p, temperament: e.target.value }))} className={inputCls} placeholder="Ex: Calmo, reservado, carinhoso..." />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Exigências e Preferências</label>
            <textarea value={personalData.preferences} onChange={(e) => setPersonalData((p) => ({ ...p, preferences: e.target.value }))} rows={3} className={inputCls} placeholder="Preferências do paciente e da família..." />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Traços Negativos a Evitar no Profissional</label>
            <textarea value={personalData.negativeTraits} onChange={(e) => setPersonalData((p) => ({ ...p, negativeTraits: e.target.value }))} rows={2} className={inputCls} placeholder="Características que não combinam com o paciente..." />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Rotina Diária</label>
            <textarea value={personalData.dailyRoutine} onChange={(e) => setPersonalData((p) => ({ ...p, dailyRoutine: e.target.value }))} rows={4} className={inputCls} placeholder="Descreva a rotina típica do paciente: horários de acordar, refeições, medicação, atividades, sono..." />
          </div>
        </div>
      </div>
    )
  }

  // ─── Step 5: Diagnósticos e Condições ───────────────────────────

  function renderStep5Diagnoses() {
    const inputCls = 'w-full rounded-xl border border-slate-300 px-4 py-3 text-base text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:text-sm'

    return (
      <div className="space-y-6">
        {/* Escalation Alert */}
        {escalationAlert && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              <div>
                <p className="text-sm font-bold text-amber-800">Recomendação de Profissional</p>
                <p className="mt-1 text-sm text-amber-700">
                  Com base nas condições selecionadas, o tipo mínimo de profissional recomendado é: <strong>{escalationAlert}</strong>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Diagnosis Categories */}
        <div>
          <h3 className="mb-4 text-base font-bold text-slate-800">Diagnósticos por Categoria</h3>
          {escalationRulesLoading ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
              Carregando condições a partir do escalonamento...
            </div>
          ) : escalationRulesError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-5 text-sm text-rose-700">
              {escalationRulesError}
            </div>
          ) : diagnosisCategories.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-5 text-sm text-amber-800">
              Nenhuma condição clínica de diagnóstico está cadastrada no escalonamento. Cadastre as regras em
              {' '}
              <strong>/dashboard/escalonamento</strong>
              {' '}
              para liberar esta etapa.
            </div>
          ) : (
            <div className="space-y-3">
              {diagnosisCategories.map((cat) => (
                <DiagnosisCategorySection
                  key={cat.key}
                  category={cat}
                  selected={diagnoses[cat.key]}
                  onToggle={(code) => toggleDiagnosis(cat.key, code)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Histórico de Quedas */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">Histórico de Quedas</label>
          <div className="flex flex-wrap gap-2">
            {FALL_HISTORY_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setFallHistory(opt)}
                className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                  fallHistory === opt
                    ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Dispositivos de Auxílio */}
        <div>
          <label className="mb-3 block text-sm font-semibold text-slate-700">
            Dispositivos de Auxílio
            {assistiveDevices.length > 0 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-700">
                {assistiveDevices.length}
              </span>
            )}
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ASSISTIVE_DEVICES.map((device) => (
              <label
                key={device}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${
                  assistiveDevices.includes(device)
                    ? 'border-teal-300 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={assistiveDevices.includes(device)}
                  onChange={() => toggleDevice(device)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                {device}
              </label>
            ))}
          </div>
        </div>

        {/* Farmácia */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
          <h3 className="mb-4 text-base font-bold text-slate-800">Farmácia</h3>
          <div className="space-y-4">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">Volume de Medicamentos</label>
              <div className="flex flex-wrap gap-2">
                {MEDICATION_VOLUME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setMedications((p) => ({ ...p, volume: opt.value }))}
                    className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
                      medications.volume === opt.value
                        ? 'border-teal-500 bg-teal-50 text-teal-700 ring-2 ring-teal-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">Lista de Medicamentos</label>
              <textarea value={medications.medicationList} onChange={(e) => setMedications((p) => ({ ...p, medicationList: e.target.value }))} rows={3} className={inputCls} placeholder="Liste os medicamentos em uso..." />
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">Alergias e Restrições</label>
              <textarea value={medications.allergies} onChange={(e) => setMedications((p) => ({ ...p, allergies: e.target.value }))} rows={2} className={inputCls} placeholder="Alergias a medicamentos, alimentos, etc..." />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ─── Step 6: ABEMID + Katz (Merged) ─────────────────────────────

  function renderStep6AbemidKatz() {
    return (
      <div className="space-y-8">
        {/* Escalation Alert */}
        {escalationAlert && (
          <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              <div>
                <p className="text-sm font-bold text-amber-800">Recomendação de Profissional</p>
                <p className="mt-1 text-sm text-amber-700">
                  Com base nas condições selecionadas, o tipo mínimo de profissional recomendado é: <strong>{escalationAlert}</strong>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ABEMID Section */}
        <div>
          <h3 className="mb-2 text-lg font-bold text-slate-800">ABEMID Expandido</h3>
          <p className="mb-4 text-sm text-slate-500">
            Selecione a opção que melhor descreve o estado atual do paciente em cada categoria.
          </p>

          <div className="space-y-4">
            {ABEMID_SECTIONS.map((section) => (
              <div key={section.key} className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="mb-4 text-sm font-bold text-slate-800">{section.label}</h3>
                <div className="space-y-2">
                  {section.options.map((opt) => (
                    <label
                      key={opt.code}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition ${
                        abemid[section.key] === opt.code
                          ? 'border-teal-400 bg-teal-50 text-teal-800 ring-1 ring-teal-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`abemid_${section.key}`}
                        checked={abemid[section.key] === opt.code}
                        onChange={() => setAbemid((p) => ({ ...p, [section.key]: opt.code }))}
                        className="h-4 w-4 border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div className="flex items-center gap-4">
          <div className="flex-1 h-px bg-slate-200" />
          <span className="text-sm font-semibold text-slate-400">Escala de Katz</span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        {/* Katz Section */}
        <div>
          <p className="mb-4 text-sm text-slate-500">
            Avalie o nível de independência do paciente em cada atividade básica da vida diária.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {KATZ_ITEMS.map((item) => (
              <div key={item.key} className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="mb-4 text-sm font-bold text-slate-800">{item.label}</h3>
                <div className="space-y-2">
                  {KATZ_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 px-4 py-3 text-sm font-medium transition ${
                        katzScale[item.key] === opt.value
                          ? `${opt.color} ring-1`
                          : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`katz_${item.key}`}
                        checked={katzScale[item.key] === opt.value}
                        onChange={() => setKatzScale((p) => ({ ...p, [item.key]: opt.value }))}
                        className="h-4 w-4 border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                      <div>
                        <span className="font-bold">{opt.shortLabel}</span>
                        <span className="ml-2 text-xs">{opt.label}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Katz Summary */}
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h3 className="mb-4 text-sm font-bold text-slate-800">Resumo Clínico</h3>
            <div className="grid grid-cols-3 gap-4 text-center mb-4">
              <div className="rounded-xl bg-green-50 border border-green-200 p-4">
                <div className="text-3xl font-bold text-green-700">{katzSummary.S}</div>
                <div className="mt-1 text-xs font-medium text-green-600">Independente (S)</div>
              </div>
              <div className="rounded-xl bg-yellow-50 border border-yellow-200 p-4">
                <div className="text-3xl font-bold text-yellow-700">{katzSummary.AV}</div>
                <div className="mt-1 text-xs font-medium text-yellow-600">Às vezes (AV)</div>
              </div>
              <div className="rounded-xl bg-red-50 border border-red-200 p-4">
                <div className="text-3xl font-bold text-red-700">{katzSummary.SEMPRE}</div>
                <div className="mt-1 text-xs font-medium text-red-600">Dependente (Sempre)</div>
              </div>
            </div>
            {(() => {
              const katzLevel = calculateKatzLevel(katzScale)
              const levelInfo = getKatzLevelLabel(katzLevel)
              return (
                <div className={`rounded-xl border p-4 text-center ${levelInfo.cls}`}>
                  <p className="text-sm font-bold">Classificação: {levelInfo.label}</p>
                  {katzLevel === 'DEPENDENCIA_TOTAL' && (
                    <p className="mt-1 text-xs">Paciente necessita de cuidado integral e supervisão constante</p>
                  )}
                  {katzLevel === 'DEPENDENCIA_PARCIAL' && (
                    <p className="mt-1 text-xs">Paciente necessita de auxílio em atividades específicas</p>
                  )}
                </div>
              )
            })()}
          </div>
        </div>
      </div>
    )
  }

  // ─── Step 5: Rotina & Responsabilidades ─────────────────

  function renderStep7Contract() {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-700">
            <strong>Atenção.</strong> Esta etapa pode definir cláusulas de contrato e responsabilidades de cada parte.
          </p>
        </div>

        {CONTRACT_SECTIONS.map((section) => (
          <div key={section.key} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-1 text-sm font-bold text-slate-800">{section.label}</h3>
            {section.note && (
              <p className="mb-3 text-xs italic text-slate-400">{section.note}</p>
            )}
            <div className="space-y-2">
              {section.options.map((opt) => (
                <label
                  key={opt}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition ${
                    contractClauses[section.key] === opt
                      ? 'border-teal-400 bg-teal-50 text-teal-800 ring-1 ring-teal-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name={`contract_${section.key}`}
                    checked={contractClauses[section.key] === opt}
                    onChange={() => setContractClauses((p) => ({ ...p, [section.key]: opt }))}
                    className="h-4 w-4 border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  {opt}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  // ─── Step 8: Confirmação ────────────────────────────────────────

  function renderStep8Confirmation() {
    const totalDiagnoses = Object.values(diagnoses).flat().length
    const abemidCount = Object.values(abemid).filter(v => v).length
    const katzCount = Object.values(katzScale).filter(v => v).length
    const contractCount = Object.values(contractClauses).filter(v => v).length
    const katzLevel = calculateKatzLevel(katzScale)

    type CheckItem = { label: string; done: boolean; critical: boolean }
    const normalizedCareType = normalizeCareType(careNeeds.careType)
    const hasShiftComponent =
      normalizedCareType === CARE_TYPE.PLANTAO || normalizedCareType === CARE_TYPE.HIBRIDO
    const hasServiceComponent =
      normalizedCareType === CARE_TYPE.SERVICO || normalizedCareType === CARE_TYPE.HIBRIDO
    const checklist: CheckItem[] = [
      { label: 'Paciente operacional vinculado', done: !!selectedPatientId, critical: true },
      { label: 'Evento gatilho definido', done: !!discovery.triggerEvent, critical: true },
      { label: 'Tipo de atendimento definido', done: !!careNeeds.careType, critical: true },
      { label: 'Agenda de plantão configurada', done: !hasShiftComponent || careSchedule.days.length > 0, critical: hasShiftComponent },
      { label: 'Agenda de serviços configurada', done: !hasServiceComponent || careSchedule.serviceDays.some((slot) => slot.start && slot.end && slot.serviceCode), critical: hasServiceComponent },
      { label: 'Data de inicio configurada', done: !!careSchedule.startDate, critical: true },
      { label: 'Prazo do atendimento definido', done: careSchedule.isIndefinite || !!careSchedule.endDate, critical: true },
      { label: 'Preferência de gênero definida', done: !!matchPreferences.preferredGender, critical: false },
      { label: 'Nome do paciente preenchido', done: !!personalData.fullName, critical: true },
      { label: `Diagnósticos selecionados (${totalDiagnoses})`, done: totalDiagnoses > 0, critical: false },
      { label: `ABEMID preenchido (${abemidCount}/6)`, done: abemidCount > 0, critical: true },
      { label: `Katz preenchido (${katzCount}/6)`, done: katzCount > 0, critical: false },
    ]
    checklist.push({ label: `Rotina & responsabilidades (${contractCount}/10)`, done: contractCount > 0, critical: false })

    const criticalMissing = checklist.filter(c => c.critical && !c.done)
    const allCriticalDone = criticalMissing.length === 0
    const completionPercent = Math.round((checklist.filter(c => c.done).length / checklist.length) * 100)

    return (
      <div className="space-y-8">
        {/* Completion Progress */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-slate-800">Completude da Avaliação</h3>
            <span className={`text-2xl font-bold ${completionPercent >= 80 ? 'text-green-600' : completionPercent >= 50 ? 'text-yellow-600' : 'text-red-600'}`}>
              {completionPercent}%
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${completionPercent >= 80 ? 'bg-green-500' : completionPercent >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
              style={{ width: `${completionPercent}%` }}
            />
          </div>
        </div>

        {/* Checklist */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="mb-4 text-base font-bold text-slate-800">Checklist de Preenchimento</h3>
          <div className="space-y-3">
            {checklist.map((item, idx) => (
              <div key={idx} className={`flex items-center gap-3 rounded-lg p-3 ${item.done ? 'bg-green-50' : item.critical ? 'bg-red-50' : 'bg-slate-50'}`}>
                {item.done ? (
                  <svg className="h-5 w-5 text-green-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                  </svg>
                ) : (
                  <svg className={`h-5 w-5 flex-shrink-0 ${item.critical ? 'text-red-400' : 'text-slate-300'}`} fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                  </svg>
                )}
                <span className={`text-sm ${item.done ? 'text-green-700' : item.critical ? 'text-red-700 font-medium' : 'text-slate-500'}`}>
                  {item.label}
                  {item.critical && !item.done && <span className="ml-1 text-xs text-red-500">(obrigatório)</span>}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Clinical Summary */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="mb-4 text-base font-bold text-slate-800">Resumo Clínico</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase">Tipo de Atendimento</p>
              <p className="mt-1 text-sm font-bold text-slate-800">
                {normalizedCareType === CARE_TYPE.PLANTAO ? 'Plantão' : normalizedCareType === CARE_TYPE.SERVICO ? 'Serviço' : normalizedCareType === CARE_TYPE.HIBRIDO ? 'Híbrido' : '-'}
              </p>
              {careSchedule.days.filter((slot) => slot.start && slot.end).length > 0 && (() => {
                const d = deriveScheduleMetrics(careSchedule.days.filter((slot) => slot.start && slot.end))
                return <p className="text-xs text-slate-500">{d.shiftTypeLabel} — {d.hoursPerDay}h/dia — {d.shiftsPerMonth} plantões/mês</p>
              })()}
              {careSchedule.serviceDays.filter((slot) => slot.start && slot.end && slot.serviceCode).length > 0 && (
                <p className="mt-1 text-xs text-slate-500">
                  {careSchedule.serviceDays.filter((slot) => slot.start && slot.end && slot.serviceCode).length} janelas de serviço ativas
                </p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase">Katz</p>
              {(() => {
                const levelInfo = getKatzLevelLabel(katzLevel)
                return <p className={`mt-1 text-sm font-bold ${levelInfo.cls.split(' ')[0]}`}>{levelInfo.label}</p>
              })()}
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-xs font-medium text-slate-500 uppercase">Prof. Recomendado</p>
              <p className="mt-1 text-sm font-bold text-slate-800">{escalationAlert || '-'}</p>
            </div>
          </div>
        </div>

        {/* Warning for critical missing */}
        {!allCriticalDone && (
          <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4">
            <div className="flex items-start gap-3">
              <svg className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
              <div>
                <p className="text-sm font-bold text-red-800">Campos obrigatórios não preenchidos</p>
                <ul className="mt-2 space-y-1">
                  {criticalMissing.map((item, idx) => (
                    <li key={idx} className="text-sm text-red-700">• {item.label}</li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-red-600">Volte às etapas anteriores para completar os campos obrigatórios antes de concluir.</p>
              </div>
            </div>
          </div>
        )}

        {allCriticalDone && (
          <div className="rounded-xl border-2 border-green-300 bg-green-50 p-4 text-center">
            <svg className="mx-auto h-8 w-8 text-green-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
            <p className="mt-2 text-sm font-bold text-green-800">Avaliação pronta para ser concluída!</p>
            <p className="mt-1 text-xs text-green-600">Todos os campos obrigatórios foram preenchidos. Clique em &ldquo;Concluir Avaliação&rdquo; para finalizar.</p>
          </div>
        )}
      </div>
    )
  }

  // ─── Detail Modal ─────────────────────────────────────────────

  function renderDetailModal() {
    if (!detailModal) return null
    const disc = parseJSON<DiscoveryData>(detailModal.discovery, defaultDiscovery)
    const pd = parseJSON<PersonalDataData>(detailModal.personalData, defaultPersonalData)
    const diag = parseJSON<DiagnosesData>(detailModal.diagnoses, defaultDiagnoses)
    const meds = parseJSON<MedicationsData>(detailModal.medications, defaultMedications)
    const ab = parseJSON<AbemidData>(detailModal.abemid, defaultAbemid)
    const katz = parseJSON<KatzScaleData>(detailModal.katzScale, defaultKatzScale)
    const cc = parseJSON<ContractClausesData>(detailModal.contractClauses, defaultContractClauses)
    const cn = normalizeCareNeedsData(detailModal.careNeeds)
    const cs = normalizeCareScheduleData(detailModal.careSchedule, cn.careType, cn.services)
    const mp = parseJSON<MatchPreferencesData>(detailModal.matchPreferences, defaultMatchPreferences)

    const allDiagLabels = (Object.entries(diag) as Array<[keyof DiagnosesData, string[]]>).flatMap(
      ([key, codes]) =>
        codes.map((code) => {
          const found = diagnosisLabelMap.get(code)
          const categoryLabel = found?.categoryLabel
            || DIAGNOSIS_CATEGORY_CONFIG.find((category) => category.key === key)?.label
            || key
          const conditionLabel = found?.label || code
          return `${categoryLabel}: ${conditionLabel}`
        })
    )

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4">
        <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 rounded-t-2xl">
            <div>
              <h2 className="text-lg font-bold text-slate-800">Detalhes da Avaliação</h2>
              <p className="text-sm text-slate-500">{detailModal.patient?.name} — {formatDate(detailModal.createdAt)}</p>
            </div>
            <button onClick={() => setDetailModal(null)} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="px-6 py-6 space-y-8">
            {/* Status Row */}
            <div className="flex flex-wrap gap-3">
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${getStatusBadge(detailModal.status).cls}`}>
                {getStatusBadge(detailModal.status).label}
              </span>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${getRiskBadge(detailModal.riskLevel).cls}`}>
                Risco: {getRiskBadge(detailModal.riskLevel).label}
              </span>
              {detailModal.recommendedProfType && (
                <span className="inline-flex rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
                  Prof.: {getProfLabel(detailModal.recommendedProfType)}
                </span>
              )}
            </div>

            {/* Care Needs */}
            {cn.careType && (() => {
              const derivedMetrics = deriveScheduleMetrics(cs.days)
              return (
                <section>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Necessidade de Atendimento</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <DetailField label="Tipo" value={normalizeCareType(cn.careType) === CARE_TYPE.PLANTAO ? 'Plantão' : normalizeCareType(cn.careType) === CARE_TYPE.SERVICO ? 'Serviço' : cn.careType} />
                    <DetailField label="Período" value={derivedMetrics.shiftTypeLabel} />
                    <DetailField label="Horas/Dia" value={`${derivedMetrics.hoursPerDay}h`} />
                    <DetailField
                      label="Vigencia"
                      value={
                        cs.startDate
                          ? `${formatDate(cs.startDate)} - ${cs.isIndefinite ? 'Indefinido' : cs.endDate ? formatDate(cs.endDate) : '-'}`
                          : '-'
                      }
                    />
                    <DetailField label="Janelas/Semana" value={String(derivedMetrics.slotsPerWeek)} />
                    <DetailField label={normalizeCareType(cn.careType) === CARE_TYPE.PLANTAO ? 'Plantões/Mês' : 'Atendimentos/Mês'} value={String(derivedMetrics.shiftsPerMonth)} />
                    {normalizeCareType(cn.careType) === CARE_TYPE.SERVICO && cn.services.length > 0 && (
                      <DetailField
                        label="Serviços"
                        value={cn.services.map((service) => `${service.name || service.code} (${service.durationHours || 0}h)`).join(', ')}
                        full
                      />
                    )}
                    {normalizeCareType(cn.careType) === CARE_TYPE.PLANTAO && cn.additionalServices.length > 0 && (
                      <DetailField
                        label="Adicionais de Plantão"
                        value={cn.additionalServices.map((service) => service.name || service.code).join(', ')}
                        full
                      />
                    )}
                    {cs.days.length > 0 && (
                      <DetailField label="Agenda" value={cs.days.map(d => `${DAY_NAMES[d.day]} ${d.start}-${d.end} (${d.hours}h)`).join(', ')} full />
                    )}
                    {cn.notes && <DetailField label="Observações" value={cn.notes} full />}
                  </div>
                </section>
              )
            })()}

            {/* Match Preferences */}
            {(mp.preferredGender || mp.requirements.length > 0) && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Preferências de Match</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {mp.preferredGender && (
                    <DetailField label="Gênero Preferido" value={mp.preferredGender === 'M' ? 'Masculino' : mp.preferredGender === 'F' ? 'Feminino' : 'Indiferente'} />
                  )}
                  {mp.requirements.length > 0 && <DetailField label="Requisitos" value={mp.requirements.join(', ')} full />}
                  {mp.avoidTraits.length > 0 && <DetailField label="Evitar" value={mp.avoidTraits.join(', ')} full />}
                  {mp.notes && <DetailField label="Observações" value={mp.notes} full />}
                </div>
              </section>
            )}

            {/* Descoberta */}
            {(disc.triggerEvent || disc.currentCareScenario) && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Descoberta Detalhada</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DetailField label="Evento Gatilho" value={disc.triggerEvent} />
                  <DetailField label="Cenário de Cuidado" value={disc.currentCareScenario} />
                  <DetailField label="Sobrecarga" value={disc.stressLevel ? `${disc.stressLevel}/10 — ${getStressLabel(disc.stressLevel)}` : null} />
                  <DetailField label="Urgência" value={disc.urgency} />
                  <DetailField label="O que tira o sono" value={disc.whatKeepsAwake} full />
                  <DetailField label="Motivo Urgência" value={disc.urgencyReason} full />
                  <DetailField label="Medos" value={disc.fears.length > 0 ? disc.fears.join(', ') : null} full />
                  <DetailField label="Histórico Cuidadores" value={disc.caregiverHistory} />
                </div>
              </section>
            )}

            {/* Dados Pessoais */}
            {pd.fullName && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Dados Pessoais</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DetailField label="Nome" value={pd.fullName} />
                  <DetailField label="CPF" value={pd.cpf} />
                  <DetailField label="Idade" value={pd.age} />
                  <DetailField label="Sexo" value={pd.sex === 'M' ? 'Masculino' : pd.sex === 'F' ? 'Feminino' : pd.sex} />
                  <DetailField label="Telefone do Paciente" value={pd.phone} />
                  <DetailField label="Contato Principal" value={pd.emergencyContact} />
                  <DetailField label="Telefone do Contato Principal" value={pd.emergencyPhone} />
                  <DetailField label="Peso/Altura" value={`${pd.weight || '-'} kg / ${pd.height || '-'} cm`} />
                  <DetailField label="Endereço" value={pd.address} full />
                  <DetailField label="Temperamento" value={pd.temperament} full />
                  <DetailField label="Preferências" value={pd.preferences} full />
                  <DetailField label="Rotina Diária" value={pd.dailyRoutine} full />
                </div>
              </section>
            )}

            {/* Diagnósticos */}
            {allDiagLabels.length > 0 && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Diagnósticos</h3>
                <div className="flex flex-wrap gap-2">
                  {allDiagLabels.map((d, i) => (
                    <span key={i} className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{d}</span>
                  ))}
                </div>
              </section>
            )}

            {/* Medicamentos */}
            {meds.volume && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Farmácia</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <DetailField label="Volume" value={MEDICATION_VOLUME_OPTIONS.find((o) => o.value === meds.volume)?.label || meds.volume} />
                  <DetailField label="Medicamentos" value={meds.medicationList} full />
                  <DetailField label="Alergias" value={meds.allergies} full />
                </div>
              </section>
            )}

            {/* ABEMID */}
            {Object.values(ab).some((v) => v) && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">ABEMID</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {ABEMID_SECTIONS.map((s) => {
                    const val = ab[s.key]
                    if (!val) return null
                    const opt = s.options.find((o) => o.code === val)
                    return <DetailField key={s.key} label={s.label} value={opt?.label || val} />
                  })}
                </div>
              </section>
            )}

            {/* Katz */}
            {Object.values(katz).some((v) => v) && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Escala de Katz</h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {KATZ_ITEMS.map((item) => {
                    const val = katz[item.key]
                    const opt = KATZ_OPTIONS.find((o) => o.value === val)
                    return (
                      <div key={item.key} className={`rounded-lg border p-3 ${opt ? opt.color.split(' ')[0] : 'bg-slate-50'} border-slate-200`}>
                        <div className="text-xs font-medium text-slate-500">{item.label}</div>
                        <div className="mt-1 text-sm font-semibold">{opt?.label || val || '-'}</div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {/* Rotina & Responsabilidades */}
            {Object.values(cc).some((v) => v) && (
              <section>
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Rotina & Responsabilidades</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {CONTRACT_SECTIONS.map((s) => {
                    const val = cc[s.key]
                    if (!val) return null
                    return <DetailField key={s.key} label={s.label} value={val} />
                  })}
                </div>
              </section>
            )}
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 flex items-center justify-end border-t border-slate-200 bg-white px-6 py-4 rounded-b-2xl">
            <button onClick={() => setDetailModal(null)} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
              Fechar
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ─── Main Render ──────────────────────────────────────────────

  return (
    <div>
      {/* Header */}
      <Breadcrumbs items={[{ label: 'Avaliações' }]} />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Avaliações</h1>
          <p className="text-sm text-slate-500">Avaliação multidimensional completa dos pacientes</p>
        </div>
        <button
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          {isAdmin ? 'Nova Avaliação' : 'Nova Avaliação do Zero'}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-3 font-semibold text-slate-600">Paciente</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 md:table-cell">Avaliador</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 sm:table-cell">Etapa</th>
                <th className="px-4 py-3 font-semibold text-slate-600">Status</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 lg:table-cell">Nível Risco</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 xl:table-cell">Prof. Recomendado</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 lg:table-cell">Data</th>
                <th className="px-4 py-3 font-semibold text-slate-600">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <div className="inline-flex items-center gap-2 text-slate-500">
                      <Spinner />
                      Carregando...
                    </div>
                  </td>
                </tr>
              ) : evaluations.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    {isAdmin
                      ? 'Nenhuma avaliação encontrada. Clique em “Nova Avaliação” para começar.'
                      : 'Nenhuma avaliação encontrada. Assuma um caso na fila ou clique em “Nova Avaliação do Zero”.'}
                  </td>
                </tr>
              ) : (
                evaluations.map((evaluation) => {
                  const statusBadge = getStatusBadge(evaluation.status)
                  const riskBadge = getRiskBadge(evaluation.riskLevel)
                  return (
                    <tr key={evaluation.id} className="border-b border-slate-100 transition hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {evaluation.patient?.name || '-'}
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 md:table-cell">
                        {evaluation.evaluator?.name || '-'}
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <span className="text-sm text-slate-600">
                          {evaluation.currentStep || 1}/{totalSteps}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${riskBadge.cls}`}>
                          {riskBadge.label}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 xl:table-cell">
                        {getProfLabel(evaluation.recommendedProfType)}
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 lg:table-cell">
                        {formatDate(evaluation.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {evaluation.status === 'EM_ANDAMENTO' && (
                            <button
                              onClick={() => openExisting(evaluation)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-teal-50 hover:text-teal-600"
                              title="Continuar"
                            >
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
                              </svg>
                            </button>
                          )}
                          <button
                            onClick={() => setDetailModal(evaluation)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-teal-50 hover:text-teal-600"
                            title="Ver Detalhes"
                          >
                            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            </svg>
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDelete(evaluation.id)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                              title="Excluir"
                            >
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                              </svg>
                            </button>
                          )}
                          {isAdmin && evaluation.status === 'CONCLUIDA' && (
                            <Link
                              href={`/dashboard/comercial?patientId=${evaluation.patientId}&evaluationId=${evaluation.id}`}
                              className="ml-1 inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-100"
                              title="Criar proposta a partir desta avaliação"
                            >
                              Criar Proposta
                              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                              </svg>
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── Full-Screen Form Modal ────────────────────────────── */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white">
          {/* Modal Top Bar */}
          <div className="flex-shrink-0 border-b border-slate-200 bg-white px-3 py-3 shadow-sm sm:px-6 sm:py-4">
            <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                <button
                  onClick={closeEvaluationModal}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  title="Fechar"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold text-slate-800 sm:text-lg">
                    {editingId ? 'Continuar Avaliação' : 'Nova Avaliação'}
                  </h2>
                  <p className="truncate text-xs text-slate-500">Mãos Amigas — Avaliação Multidimensional</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 sm:hidden">
                  {currentStep}/{totalSteps}
                </span>
                {saving && (
                  <div className="hidden items-center gap-2 text-sm text-teal-600 sm:flex">
                    <Spinner className="h-4 w-4" />
                    Salvando...
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Stepper */}
          <div className="flex-shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-3 sm:px-6 sm:py-5">
            <div className="mx-auto max-w-5xl">
              <Stepper stepLabels={stepLabels} currentStep={currentStep} completedSteps={completedSteps} />
            </div>
          </div>

          {/* Form Content */}
          <div ref={stepContentScrollRef} className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-5xl px-3 py-4 sm:px-6 sm:py-8">
              {formError && (
                <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {formError}
                </div>
              )}
              {renderStepContent()}
            </div>
          </div>

          {/* Bottom Navigation */}
          <div
            className="flex-shrink-0 border-t border-slate-200 bg-white px-3 py-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] sm:px-6 sm:py-4"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
          >
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex w-full gap-2 sm:w-auto">
                {currentStep > 1 && (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-base font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-0 sm:w-auto sm:px-5 sm:py-2.5 sm:text-sm"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                    </svg>
                    Voltar
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeEvaluationModal}
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-4 py-3 text-base font-medium text-slate-700 transition hover:bg-slate-50 sm:min-h-0 sm:w-auto sm:px-5 sm:py-2.5 sm:text-sm"
                >
                  Cancelar
                </button>
              </div>
              <div className="w-full sm:w-auto">
                {currentStep < totalSteps ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    disabled={saving}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-50 sm:min-h-0 sm:w-auto sm:py-2.5 sm:text-sm"
                  >
                    {saving ? <Spinner className="h-4 w-4" /> : null}
                    Próximo
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinish}
                    disabled={saving}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-green-700 disabled:opacity-50 sm:min-h-0 sm:w-auto sm:py-2.5 sm:text-sm"
                  >
                    {saving ? <Spinner className="h-4 w-4" /> : (
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                    )}
                    Concluir Avaliação
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {renderDetailModal()}
    </div>
  )
}

// ─── Detail Field Component ───────────────────────────────────────

function DetailField({
  label,
  value,
  full,
}: {
  label: string
  value: string | null | undefined
  full?: boolean
}) {
  return (
    <div className={full ? 'sm:col-span-2' : ''}>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{value || '-'}</dd>
    </div>
  )
}
