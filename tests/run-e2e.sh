#!/bin/bash
# Script para rodar E2E tests em ambiente local

set -e

echo "=== HomeCare E2E Test Runner ==="

# Verificar se Node está instalado
if ! command -v node &> /dev/null; then
    echo "Node.js não encontrado. Instale primeiro."
    exit 1
fi

# Verificar se PostgreSQL está rodando
echo "Verificando banco de dados..."
if ! nc -z localhost 5432 2>/dev/null; then
    echo "PostgreSQL não está rodando. Tentando iniciar..."
    docker-compose up -d db
    sleep 5
fi

# Definir variáveis de ambiente
export NODE_ENV=test
export E2E_BASE_URL=${E2E_BASE_URL:-http://localhost:3000}

echo "Criando banco de dados de teste..."
npx prisma db push --skip-seed 2>/dev/null || npx prisma db push

echo "Instalando dependências do Playwright..."
npx playwright install --with-deps chromium 2>/dev/null || true

echo "Iniciando aplicação em background..."
npm run dev &
APP_PID=$!

# Esperar aplicação ficar pronta
echo "Aguardando aplicação iniciar..."
for i in {1..30}; do
    if curl -s http://localhost:3000/api/health > /dev/null 2>&1; then
        echo "Aplicação iniciada!"
        break
    fi
    sleep 2
done

# Rodar testes
echo "Rodando testes E2E..."
npx playwright test --reporter=list || true

# Cleanup
echo "Parando aplicação..."
kill $APP_PID 2>/dev/null || true

echo "=== Testes finalizados ==="
echo "Para ver relatório: npx playwright show-report"