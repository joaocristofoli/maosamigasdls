export const documentTemplateTypes = [
  { value: 'PROPOSTA_PACIENTE', label: 'Proposta para o paciente' },
  { value: 'CONTRATO_AVALIADOR', label: 'Contrato com o avaliador' },
  { value: 'CONTRATO_PACIENTE', label: 'Contrato com o paciente' },
  { value: 'CONTRATO_PROFISSIONAL_CUIDADOR', label: 'Contrato do cuidador' },
  { value: 'CONTRATO_PROFISSIONAL_TECNICO', label: 'Contrato do tecnico de enfermagem' },
  { value: 'CONTRATO_PROFISSIONAL_ENFERMEIRO', label: 'Contrato do enfermeiro' },
] as const

export const documentTemplateStatuses = [
  { value: 'RASCUNHO', label: 'Rascunho' },
  { value: 'PUBLICADO', label: 'Publicado' },
  { value: 'ARQUIVADO', label: 'Arquivado' },
] as const

export const documentTemplateTypeLabelMap = Object.fromEntries(
  documentTemplateTypes.map((item) => [item.value, item.label])
) as Record<(typeof documentTemplateTypes)[number]['value'], string>

export type DocumentTemplateType = (typeof documentTemplateTypes)[number]['value']
export type DocumentTemplateStatus = (typeof documentTemplateStatuses)[number]['value']

export const placeholderSectionDefinitions = [
  {
    key: 'PACIENTE',
    title: 'Paciente',
    description: 'dados cadastrais do paciente e contatos',
  },
  {
    key: 'AVALIACAO',
    title: 'Avaliação',
    description: 'descoberta, diagnósticos, ABEMID, Katz, risco, preferências',
  },
  {
    key: 'ATENDIMENTO_AGENDA',
    title: 'Atendimento / Agenda',
    description: 'tipo de cuidado, agenda, turnos, horas, frequência',
  },
  {
    key: 'FINANCEIRO_PROPOSTA',
    title: 'Financeiro / Proposta',
    description: 'valor, desconto, ISS, margem, taxa, serviços',
  },
  {
    key: 'VIGENCIA_ASSINATURA',
    title: 'Vigência / Assinatura',
    description: 'datas, período, local de assinatura',
  },
  {
    key: 'PROFISSIONAL',
    title: 'Profissional',
    description: 'nome, CPF, registro, experiência, motivação',
  },
  {
    key: 'CONTRATANTE_RESPONSAVEL',
    title: 'Contratante / Responsável',
    description: 'CPF e endereço do contratante',
  },
  {
    key: 'CONDICIONAIS',
    title: 'Condicionais',
    description: 'blocos {{#se ...}}',
  },
] as const

export type PlaceholderSectionKey = (typeof placeholderSectionDefinitions)[number]['key']

export function isContractTemplateType(type: string) {
  return type.startsWith('CONTRATO_')
}

export interface TemplatePlaceholder {
  placeholder: string
  description: string
  category: string
  templateTypes?: DocumentTemplateType[]
}

function isPatientResponsiblePlaceholder(placeholder: string) {
  return [
    '{{cpf_contratante}}',
    '{{cpf_responsavel_legal_financeiro}}',
    '{{endereco_contratante}}',
    '{{endereco_responsavel_legal_financeiro}}',
  ].includes(placeholder)
}

export function getPlaceholderSectionKey(item: TemplatePlaceholder): PlaceholderSectionKey {
  if (isPatientResponsiblePlaceholder(item.placeholder)) return 'CONTRATANTE_RESPONSAVEL'
  if (item.category === 'Paciente') return 'PACIENTE'
  if (item.category === 'Clinico') return 'AVALIACAO'
  if (item.category === 'Atendimento') return 'ATENDIMENTO_AGENDA'
  if (item.category === 'Financeiro') return 'FINANCEIRO_PROPOSTA'
  if (item.category === 'Vigencia') return 'VIGENCIA_ASSINATURA'
  if (item.category === 'Profissional') return 'PROFISSIONAL'
  return 'CONDICIONAIS'
}

export function getPlaceholderOrigin(item: TemplatePlaceholder) {
  const section = getPlaceholderSectionKey(item)

  if (section === 'PACIENTE') return 'Paciente'
  if (section === 'AVALIACAO') return 'Avaliação'
  if (section === 'ATENDIMENTO_AGENDA') return 'Avaliação'
  if (section === 'FINANCEIRO_PROPOSTA') return 'Proposta'
  if (section === 'CONTRATANTE_RESPONSAVEL') return 'Contrato'
  if (section === 'CONDICIONAIS') return 'Template'
  if (
    ['{{data_assinatura}}', '{{local_assinatura}}', '{{local_data_assinatura}}'].includes(item.placeholder)
  ) {
    return 'Contrato'
  }
  if (['{{data_inicio}}', '{{data_fim}}', '{{periodo_contrato}}'].includes(item.placeholder)) {
    return 'Proposta'
  }
  return 'Candidato / Profissional'
}

export function getPlaceholderCompatibleTypeLabels(item: TemplatePlaceholder) {
  const types = item.templateTypes && item.templateTypes.length > 0
    ? item.templateTypes
    : documentTemplateTypes.map((type) => type.value)

  return types.map((type) => ({
    value: type,
    label: documentTemplateTypeLabelMap[type],
  }))
}

export function getPlaceholderScopeLabel(item: TemplatePlaceholder) {
  const types = item.templateTypes || []

  if (types.length === 0) return 'Sempre disponível'

  const proposalTypes = types.filter((type) => type.startsWith('PROPOSTA_'))
  const contractTypes = types.filter((type) => type.startsWith('CONTRATO_'))
  const professionalTypes = types.filter((type) =>
    type.startsWith('CONTRATO_PROFISSIONAL_') || type === 'CONTRATO_AVALIADOR'
  )
  const patientTypes = types.filter((type) => type === 'PROPOSTA_PACIENTE' || type === 'CONTRATO_PACIENTE')

  if (patientTypes.length === types.length) return 'Só paciente'
  if (professionalTypes.length === types.length) return 'Só profissional'
  if (proposalTypes.length === types.length) return 'Só proposta'
  if (contractTypes.length === types.length) return 'Só contrato'
  return 'Sempre disponível'
}

export const availableTemplatePlaceholders: TemplatePlaceholder[] = [
  { placeholder: '{{nome_paciente}}', description: 'Nome do paciente', category: 'Paciente' },
  { placeholder: '{{nome_completo_paciente}}', description: 'Nome completo (da avaliacao)', category: 'Paciente' },
  { placeholder: '{{cpf_paciente}}', description: 'CPF do paciente', category: 'Paciente' },
  { placeholder: '{{telefone_paciente}}', description: 'Telefone do caso', category: 'Paciente' },
  { placeholder: '{{email_paciente}}', description: 'Email do caso', category: 'Paciente' },
  { placeholder: '{{telefone_paciente_proprio}}', description: 'Telefone proprio do paciente', category: 'Paciente' },
  { placeholder: '{{email_paciente_proprio}}', description: 'Email proprio do paciente', category: 'Paciente' },
  { placeholder: '{{nome_contato_principal}}', description: 'Nome do contato principal do caso', category: 'Paciente' },
  { placeholder: '{{telefone_contato_principal}}', description: 'Telefone do contato principal do caso', category: 'Paciente' },
  { placeholder: '{{email_contato_principal}}', description: 'Email do contato principal do caso', category: 'Paciente' },
  { placeholder: '{{relacao_contato_principal}}', description: 'Relacao do contato principal com o paciente', category: 'Paciente' },
  { placeholder: '{{nome_responsavel_principal}}', description: 'Nome do responsavel principal', category: 'Paciente' },
  { placeholder: '{{telefone_responsavel_principal}}', description: 'Telefone do responsavel principal', category: 'Paciente' },
  { placeholder: '{{email_responsavel_principal}}', description: 'Email do responsavel principal', category: 'Paciente' },
  { placeholder: '{{relacao_responsavel_principal}}', description: 'Relacao do responsavel principal com o paciente', category: 'Paciente' },
  { placeholder: '{{endereco_paciente}}', description: 'Endereco do paciente', category: 'Paciente' },
  { placeholder: '{{bairro_paciente}}', description: 'Bairro do paciente', category: 'Paciente' },
  { placeholder: '{{cidade_paciente}}', description: 'Cidade do paciente', category: 'Paciente' },
  { placeholder: '{{estado_paciente}}', description: 'UF do paciente', category: 'Paciente' },
  { placeholder: '{{cpf_contratante}}', description: 'CPF do contratante / responsavel legal-financeiro', category: 'Paciente', templateTypes: ['CONTRATO_PACIENTE'] },
  { placeholder: '{{cpf_responsavel_legal_financeiro}}', description: 'Alias do CPF do contratante / responsavel legal-financeiro', category: 'Paciente', templateTypes: ['CONTRATO_PACIENTE'] },
  { placeholder: '{{endereco_contratante}}', description: 'Endereco do contratante / responsavel legal-financeiro', category: 'Paciente', templateTypes: ['CONTRATO_PACIENTE'] },
  { placeholder: '{{endereco_responsavel_legal_financeiro}}', description: 'Alias do endereco do contratante / responsavel legal-financeiro', category: 'Paciente', templateTypes: ['CONTRATO_PACIENTE'] },
  { placeholder: '{{idade_paciente}}', description: 'Idade do paciente', category: 'Paciente' },
  { placeholder: '{{sexo_paciente}}', description: 'Sexo do paciente', category: 'Paciente' },
  { placeholder: '{{rotina_diaria}}', description: 'Rotina diaria do paciente', category: 'Paciente' },

  { placeholder: '{{quadro_clinico}}', description: 'Quadro clinico / descoberta', category: 'Clinico' },
  { placeholder: '{{diagnosticos}}', description: 'Diagnosticos da avaliacao', category: 'Clinico' },
  { placeholder: '{{abemid}}', description: 'Resumo ABEMID', category: 'Clinico' },
  { placeholder: '{{nivel_risco}}', description: 'Nivel de risco', category: 'Clinico' },
  { placeholder: '{{medicacoes}}', description: 'Resumo de medicacoes e alergias', category: 'Clinico' },
  { placeholder: '{{mobilidade}}', description: 'Mobilidade do paciente', category: 'Clinico' },
  { placeholder: '{{necessidades_especiais}}', description: 'Necessidades especiais resumidas', category: 'Clinico' },
  { placeholder: '{{clausulas_contrato}}', description: 'Clausulas operacionais da avaliacao', category: 'Clinico' },

  { placeholder: '{{tipo_profissional}}', description: 'Profissional recomendado na avaliacao', category: 'Atendimento' },
  { placeholder: '{{tipo_servico}}', description: 'Rotulo principal do servico/profissional', category: 'Atendimento' },
  { placeholder: '{{frequencia}}', description: 'Frequencia da avaliacao', category: 'Atendimento' },
  { placeholder: '{{turno}}', description: 'Turno salvo na avaliacao', category: 'Atendimento' },
  { placeholder: '{{data_avaliacao}}', description: 'Data da avaliacao', category: 'Atendimento' },
  { placeholder: '{{tipo_cuidado}}', description: 'Tipo do cuidado / servico', category: 'Atendimento' },
  { placeholder: '{{tipo_atendimento}}', description: 'Servico ou plantao', category: 'Atendimento' },
  { placeholder: '{{turno_atendimento}}', description: 'Turno derivado da agenda', category: 'Atendimento' },
  { placeholder: '{{horas_dia}}', description: 'Carga horaria diaria', category: 'Atendimento' },
  { placeholder: '{{agenda_dias}}', description: 'Agenda da avaliacao', category: 'Atendimento' },
  { placeholder: '{{genero_cuidador}}', description: 'Preferencia de genero do profissional', category: 'Atendimento' },
  { placeholder: '{{detalhes_servico}}', description: 'Detalhes livres do servico', category: 'Atendimento' },
  { placeholder: '{{descricao_proposta}}', description: 'Descricao livre da proposta', category: 'Atendimento' },
  { placeholder: '{{status_proposta}}', description: 'Status atual da proposta', category: 'Atendimento' },
  { placeholder: '{{data_proposta}}', description: 'Data de criacao da proposta', category: 'Atendimento' },
  { placeholder: '{{titulo_proposta}}', description: 'Titulo sugerido da proposta', category: 'Atendimento' },

  { placeholder: '{{valor}}', description: 'Valor total da proposta', category: 'Financeiro' },
  { placeholder: '{{valor_extenso}}', description: 'Valor por extenso', category: 'Financeiro' },
  { placeholder: '{{metodo_pagamento}}', description: 'Metodo de pagamento', category: 'Financeiro' },
  { placeholder: '{{periodo_pagamento}}', description: 'Periodo de pagamento', category: 'Financeiro' },
  { placeholder: '{{tipo_contrato}}', description: 'Tipo de contrato', category: 'Financeiro' },
  { placeholder: '{{desconto_percentual}}', description: 'Percentual de desconto', category: 'Financeiro' },
  { placeholder: '{{desconto_valor}}', description: 'Valor do desconto', category: 'Financeiro' },
  { placeholder: '{{valor_plantao}}', description: 'Valor unitario do plantao', category: 'Financeiro' },
  { placeholder: '{{plantoes_mes}}', description: 'Quantidade de plantoes por mes', category: 'Financeiro' },
  { placeholder: '{{valor_base_12h}}', description: 'Valor base usado no calculo', category: 'Financeiro' },
  { placeholder: '{{fator_hora}}', description: 'Fator horario aplicado', category: 'Financeiro' },
  { placeholder: '{{margem}}', description: 'Margem financeira aplicada', category: 'Financeiro' },
  { placeholder: '{{iss}}', description: 'Valor de ISS calculado', category: 'Financeiro' },
  { placeholder: '{{taxa_pagamento}}', description: 'Taxa do meio de pagamento', category: 'Financeiro' },
  { placeholder: '{{servicos_adicionais}}', description: 'Resumo dos servicos adicionais', category: 'Financeiro' },
  { placeholder: '{{servicos_contratados}}', description: 'Lista detalhada dos servicos contratados', category: 'Financeiro' },
  { placeholder: '{{servicos_contratados_lista}}', description: 'Lista simples dos servicos contratados', category: 'Financeiro' },
  { placeholder: '{{quantidade_servicos_mes}}', description: 'Quantidade total de servicos do mes', category: 'Financeiro' },
  { placeholder: '{{subtotal_servicos}}', description: 'Subtotal dos servicos', category: 'Financeiro' },

  { placeholder: '{{data_inicio}}', description: 'Data de inicio', category: 'Vigencia' },
  { placeholder: '{{data_fim}}', description: 'Data de fim', category: 'Vigencia' },
  { placeholder: '{{periodo_contrato}}', description: 'Periodo do contrato', category: 'Vigencia' },
  { placeholder: '{{data_assinatura}}', description: 'Data de assinatura', category: 'Vigencia', templateTypes: ['CONTRATO_PACIENTE', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{local_assinatura}}', description: 'Local de assinatura', category: 'Vigencia', templateTypes: ['CONTRATO_PACIENTE', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{local_data_assinatura}}', description: 'Local e data de assinatura formatados juntos', category: 'Vigencia', templateTypes: ['CONTRATO_PACIENTE', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },

  { placeholder: '{{nome_profissional}}', description: 'Nome do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{cpf_profissional}}', description: 'CPF do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{telefone_profissional}}', description: 'Telefone do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{email_profissional}}', description: 'Email do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{genero_profissional}}', description: 'Genero do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{registro_profissional}}', description: 'Registro profissional / COREN', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{experiencia_profissional}}', description: 'Resumo de experiencia do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },
  { placeholder: '{{motivacao_profissional}}', description: 'Motivacao do profissional', category: 'Profissional', templateTypes: ['CONTRATO_AVALIADOR', 'CONTRATO_PROFISSIONAL_CUIDADOR', 'CONTRATO_PROFISSIONAL_TECNICO', 'CONTRATO_PROFISSIONAL_ENFERMEIRO'] },

  { placeholder: '{{#se tipo_cuidado == "PLANTAO"}}...{{/se}}', description: 'Bloco condicional por tipo de atendimento', category: 'Condicional' },
  { placeholder: '{{#se tipo_cuidado == "SERVICO"}}...{{/se}}', description: 'Bloco condicional por tipo de atendimento', category: 'Condicional' },
  { placeholder: '{{#se tipo_cuidado != "SERVICO"}}...{{/se}}', description: 'Bloco condicional por diferenca de tipo', category: 'Condicional' },
]
