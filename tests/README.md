# Plano de Testes E2E - HomeCare

## Executando os Testes

### Pré-requisitos
```bash
# 1. Iniciar banco de dados
docker-compose up -d

# 2. Criar banco e seed
npx prisma db push
npx prisma db seed

# 3. Iniciar aplicação
npm run dev
```

### Executar testes
```bash
# Todos os testes
npm run test:e2e

# Com UI do Playwright
npm run test:e2e:ui
```

## Casos de Teste

### 1. Fluxo Lead → Paciente → Ativo

| ID | Teste | Pré-condição | Ação | Esperado |
|----|-------|--------------|------|----------|
| E2E-01 | Criar lead público | Nenhuma | POST /api/leads | Lead criado, status=NOVO |
| E2E-02 | Listar leads como admin | Admin logado | GET /api/leads | Retorna todos os leads |
| E2E-03 | Listar leads como avaliador | Avaliador logado | GET /api/leads | Retorna apenas leads da cidade |
| E2E-04 | Criar paciente | Admin logado | POST /api/patients | Paciente criado |
| E2E-05 | Criar avaliação | Admin logado + paciente | POST /api/evaluations | Avaliação criada, patient→AVALIADO |
| E2E-06 | Concluir avaliação | Avaliador logado | PUT /api/evaluations/:id status=CONCLUIDA | patient atualizado |
| E2E-07 | Criar proposta | Admin logado | POST /api/proposals | Proposta criada |
| E2E-08 | Enviar proposta | Admin logado | PUT /api/propostas/:id status=ENVIADA | patient→PROPOSTA_ENVIADA |
| E2E-09 | Aceitar proposta | Admin logado | PUT /api/propostas/:id status=ACEITA | patient→ACEITO |
| E2E-10 | Gerar contrato | Admin logado + proposta aceita | POST /api/contracts | Contrato criado |
| E2E-11 | Assinar contrato | Admin logado | PATCH /api/contracts status=ASSINADO | patient→CONTRATADO |
| E2E-12 | Criar/alocar shift | Admin logado | POST /api/shifts | Shift criado |
| E2E-13 | Aceitar shift | Profissional logado | PUT /api/shifts/:id acceptanceStatus=ACEITO | patient→ATIVO |

### 2. Permissões

| ID | Teste | Papel | Ação | Esperado |
|----|-------|-------|------|----------|
| PERM-01 | Admin acessa patients | ADMIN | GET /api/patients | 200 OK |
| PERM-02 | Avaliador acessa patients | AVALIADOR | GET /api/patients | 403 Forbidden |
| PERM-03 | Admin cria proposta | ADMIN | POST /api/proposals | 201 Created |
| PERM-04 | Avaliador cria proposta | AVALIADOR | POST /api/proposals | 403 Forbidden |
| PERM-05 | Público acessa leads | None | GET /api/leads | 401 Unauthorized |
| PERM-06 | Avaliador filtra por cidade | AVALIADOR | GET /api/leads?city=São Paulo | Apenas da cidade |

### 3. Validações

| ID | Teste | Input | Esperado |
|----|-------|-------|----------|
| VAL-01 | CPF inválido | cpf="12345678901" | 400 Bad Request |
| VAL-02 | CPF válido | cpf="123.456.789-01" | 201 Created |
| VAL-03 | Email inválido | email="teste" | 400 Bad Request |
| VAL-04 | Email válido | email="teste@teste.com" | 201 Created |
| VAL-05 | Patient ID inexistente | patientId=99999 | 400 Bad Request |
| VAL-06 | Telefone inválido | phone="123" | 400 Bad Request |

### 4. Observabilidade

| ID | Teste | Verificação | Esperado |
|----|-------|-------------|----------|
| OBS-01 | Healthcheck | GET /api/health | Status healthy, database connected |
| OBS-02 | Métricas admin | GET /api/metrics | Dashboard com patients, proposals, contracts |
| OBS-03 | Logs de transição | Console output | [PATIENT_STATUS], [PROPOSAL_STATUS], etc |

### 5. Regressão

| ID | Teste | Cenário | Esperado |
|----|-------|---------|----------|
| REG-01 | Proposta sem evaluation | POST /api/proposals sem evaluationId | 400 Bad Request |
| REG-02 | Contrato sem proposta | POST /api/contracts sem proposta | 400 Bad Request |
| REG-03 | Excluir paciente com contratos | DELETE /api/patients/:id | 400 ou cascade delete |
| REG-04 | Múltiplas propostas mesmo paciente | POST /api/proposals múltiplas | Permite (diferente de 1:1) |

## Credenciais de Teste

Configure no arquivo `.env.test` ou use o seed padrão:

```env
# Usuários do seed
ADMIN: admin@homecare.com / admin123
AVALIADOR: avaliador@homecare.com / avaliador123
PROFISSIONAL: profissional@homecare.com / profissional123
```

## Variáveis de Ambiente

```env
# .env.test
E2E_BASE_URL=http://localhost:3000
DATABASE_URL=postgresql://homecare:homecare_dev_2024@localhost:5432/homecare
```

## Executando Testes Específicos

```bash
# Apenas testes de fluxo
npx playwright test --grep "Fluxo Lead"

# Apenas testes de permissão
npx playwright test --grep "Permissões"

# Apenas testes de validação
npx playwright test --grep "Validações"

# Com verbose
npx playwright test --reporter=list

# Gerar relatório HTML
npx playwright test --reporter=html
```

## Debug

```bash
# Ver traces
npx playwright show-trace test-results/

# UI interativa
npx playwright test --ui
```