import { PrismaClient } from '@prisma/client'
import bcryptjs from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  // DECISÃO DE AUDITORIA: Senha admin vem de env var — nunca hardcoded
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error(
      '❌ ADMIN_INITIAL_PASSWORD não definida ou menor que 12 caracteres.\n' +
      '   Defina em .env antes de rodar o seed.\n' +
      '   Exemplo: ADMIN_INITIAL_PASSWORD=MinhaSenhaSegura2024!'
    )
  }

  const hashedPassword = await bcryptjs.hash(adminPassword, 12)

  await prisma.user.upsert({
    where: { email: 'admin@cuidar.com' },
    update: {},
    create: {
      name: 'Administrador',
      email: 'admin@cuidar.com',
      password: hashedPassword,
      role: 'ADMIN',
    },
  })

  // Create a default contract template
  await prisma.contractTemplate.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'Contrato Padrão de Prestação de Serviços',
      content: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE CUIDADOS DOMICILIARES

CONTRATANTE: {{nome_paciente}}, inscrito(a) no CPF sob o nº {{cpf_paciente}}, residente e domiciliado(a) em {{endereco_paciente}}, {{bairro_paciente}}, {{cidade_paciente}} - {{estado_paciente}}, telefone do contato principal {{telefone_contato_principal}}, e-mail do contato principal {{email_contato_principal}}.

CONTRATADA: [NOME DA EMPRESA], inscrita no CNPJ sob o nº [CNPJ], com sede em [ENDEREÇO DA EMPRESA].

CLÁUSULA PRIMEIRA - DO OBJETO
O presente contrato tem por objeto a prestação de serviços de {{tipo_servico}}, com frequência {{frequencia}}, no turno {{turno}}, conforme avaliação realizada em {{data_avaliacao}}.

CLÁUSULA SEGUNDA - DO VALOR
Pelo serviço prestado, a CONTRATANTE pagará à CONTRATADA o valor de R$ {{valor}} ({{valor_extenso}}).

CLÁUSULA TERCEIRA - DAS CONDIÇÕES DO PACIENTE
O paciente apresenta o seguinte quadro clínico: {{quadro_clinico}}.
Medicações em uso: {{medicacoes}}.
Mobilidade: {{mobilidade}}.
Necessidades especiais: {{necessidades_especiais}}.

CLÁUSULA QUARTA - DOS SERVIÇOS INCLUSOS
{{detalhes_servico}}

CLÁUSULA QUINTA - DA VIGÊNCIA
O presente contrato terá vigência de 12 (doze) meses a partir da data de sua assinatura, podendo ser renovado por iguais períodos mediante acordo entre as partes.

CLÁUSULA SEXTA - DA RESCISÃO
O presente contrato poderá ser rescindido por qualquer das partes, mediante aviso prévio de 30 (trinta) dias.

CLÁUSULA SÉTIMA - DO FORO
Fica eleito o foro da comarca de {{cidade_paciente}} para dirimir quaisquer dúvidas oriundas do presente contrato.

{{cidade_paciente}}, ____ de ______________ de ________.

_________________________________
CONTRATANTE: {{nome_paciente}}

_________________________________
CONTRATADA: [NOME DA EMPRESA]`,
    },
  })

  console.log('Seed concluído! Admin: admin@cuidar.com (senha definida via ADMIN_INITIAL_PASSWORD)')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
