# Sistema de Gestão — Home Care (CuidarSênior)

Sistema de gestão operacional para empresas de home care. Cobre o fluxo completo desde a captação de leads até o controle financeiro de profissionais.

## Stack

- **Runtime:** Node.js 20+
- **Framework:** Next.js 14 (App Router, standalone)
- **Linguagem:** TypeScript (strict mode)
- **Banco:** PostgreSQL 16
- **ORM:** Prisma 5
- **Auth:** NextAuth 4 (JWT + Credentials)
- **Validação:** Zod
- **Styling:** Tailwind CSS 3
- **PDF:** jsPDF (dynamic import)

## Pré-requisitos

- Node.js >= 20
- Docker e Docker Compose (para banco PostgreSQL)
- npm

## Setup Local

```bash
# 1. Instale dependências
npm install

# 2. Configure variáveis de ambiente
cp .env.example .env
# Edite .env com seus valores (ver seção abaixo)

# 3. Suba o banco PostgreSQL
docker compose up db -d

# 4. Gere/reaplique as migrações para PostgreSQL
npx prisma migrate dev

# 5. Rode o seed (cria admin inicial)
npx prisma db seed

# 6. Inicie o servidor de desenvolvimento
npm run dev
```

Acesse: http://localhost:3000

Importante: este repositório foi migrado de SQLite para PostgreSQL. Se você estiver atualizando um ambiente antigo, suba o banco com `docker compose up db -d` e regenere as migrações locais com `npx prisma migrate dev` antes de validar o fluxo completo.

## Variáveis de Ambiente

| Variável | Obrigatória | Descrição |
|----------|------------|-----------|
| `DATABASE_URL` | ✅ | Connection string PostgreSQL |
| `NEXTAUTH_SECRET` | ✅ | Secret para JWT. Gere com `openssl rand -base64 32` |
| `NEXTAUTH_URL` | ✅ | URL base da aplicação (ex: `http://localhost:3000`) |
| `ADMIN_INITIAL_PASSWORD` | ✅ (seed) | Senha do admin inicial. Mínimo 12 caracteres |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | ❌ | Número do WhatsApp para contato (com DDI+DDD) |
| `LOG_LEVEL` | ❌ | Nível de log: `debug`, `info`, `warn`, `error` |

## Scripts

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm start` | Inicia build de produção |
| `npm test` | Roda testes |
| `npm run test:watch` | Testes em modo watch |
| `npx prisma studio` | Interface visual do banco |
| `npx prisma migrate dev` | Cria nova migração |

## Arquitetura

```
src/
├── app/
│   ├── api/            # 54+ API routes (REST)
│   │   ├── auth/       # NextAuth endpoints
│   │   ├── patients/   # CRUD pacientes
│   │   ├── leads/      # Gestão de leads
│   │   ├── evaluations/# Avaliações clínicas
│   │   ├── proposals/  # Propostas comerciais
│   │   ├── contracts/  # Contratos
│   │   ├── shifts/     # Alocação de profissionais
│   │   ├── payments/   # Cobranças
│   │   └── health/     # Health check
│   ├── dashboard/      # Páginas administrativas (auth required)
│   ├── orcamento/      # Formulário público de orçamento
│   └── trabalhe-conosco/ # Formulário público de candidatos
├── lib/
│   ├── auth.ts         # Configuração NextAuth
│   ├── prisma.ts       # Instância Prisma
│   ├── pricing.ts      # Motor de precificação
│   ├── api.ts          # Wrapper de fetch para frontend
│   ├── api-utils.ts    # Helpers de API (parseAndValidate, requireAuth)
│   ├── schemas.ts      # Schemas Zod
│   ├── validation.ts   # Normalização (CPF, phone, email)
│   ├── rate-limit.ts   # Rate limiting in-memory
│   ├── logger.ts       # Structured logging (Pino)
│   └── patient-utils.ts# Funções compartilhadas de paciente
├── types/
│   └── next-auth.d.ts  # Declarações de tipo NextAuth
prisma/
├── schema.prisma       # 18+ modelos (PostgreSQL)
├── migrations/         # Histórico de migrações
└── seed.ts             # Seed inicial (admin + template)
```

## Fluxo de Negócio

Lead → Triagem → Avaliação (9 steps clínicos) → Proposta → Contrato → Alocação → Financeiro

## Deploy (Produção)

```bash
docker compose up -d
```

Ou build manual:
```bash
npm run build
npm start
```
