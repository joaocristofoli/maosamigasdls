import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Generates a production-ready .env.production file with
 * cryptographically secure secrets. Run once before first deploy.
 *
 * Usage: npx tsx scripts/setup-env.ts
 */

function generateHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex')
}

function generatePassword(length: number): string {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lowercase = 'abcdefghijklmnopqrstuvwxyz'
  const digits = '0123456789'
  const symbols = '!@#$%&*()-_=+[]{}|;:,.<>?'
  const all = uppercase + lowercase + digits + symbols

  // Guarantee at least one of each category
  const required = [
    uppercase[crypto.randomInt(uppercase.length)],
    lowercase[crypto.randomInt(lowercase.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)],
  ]

  const remaining = Array.from({ length: length - required.length }, () =>
    all[crypto.randomInt(all.length)]
  )

  // Shuffle using Fisher-Yates
  const chars = [...required, ...remaining]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }

  return chars.join('')
}

function main() {
  const outputPath = path.resolve(__dirname, '..', '.env.production')

  if (fs.existsSync(outputPath)) {
    console.error('❌ .env.production already exists. Delete it manually to regenerate.')
    process.exit(1)
  }

  const nextAuthSecret = generateHex(64)
  const adminPassword = generatePassword(24)
  const postgresPassword = generateHex(16)

  const content = `# ─── Gerado automaticamente por scripts/setup-env.ts ───
# Data: ${new Date().toISOString()}
# ⚠️  NÃO commitar este arquivo. Já está no .gitignore.

# Banco de dados PostgreSQL
POSTGRES_PASSWORD=${postgresPassword}
DATABASE_URL=postgresql://homecare:${postgresPassword}@db:5432/homecare

# NextAuth — gerado com crypto.randomBytes(64)
NEXTAUTH_SECRET=${nextAuthSecret}
NEXTAUTH_URL=https://SEU_DOMINIO_AQUI

# Senha inicial do admin — mude após primeiro login
ADMIN_INITIAL_PASSWORD=${adminPassword}

# WhatsApp (com DDI+DDD, sem espaços ou traços)
NEXT_PUBLIC_WHATSAPP_NUMBER=5571999999999

# Logging
LOG_LEVEL=info
`

  fs.writeFileSync(outputPath, content, 'utf-8')

  console.log('✅ .env.production gerado com sucesso!')
  console.log(`   Caminho: ${outputPath}`)
  console.log('')
  console.log('   Secrets gerados:')
  console.log(`   NEXTAUTH_SECRET: ${nextAuthSecret.slice(0, 8)}...${nextAuthSecret.slice(-8)} (128 chars)`)
  console.log(`   ADMIN_INITIAL_PASSWORD: ${adminPassword.slice(0, 4)}...${adminPassword.slice(-4)} (24 chars)`)
  console.log(`   POSTGRES_PASSWORD: ${postgresPassword.slice(0, 4)}...${postgresPassword.slice(-4)} (32 chars)`)
  console.log('')
  console.log('⚠️  IMPORTANTE: Altere NEXTAUTH_URL para seu domínio real.')
  console.log('⚠️  IMPORTANTE: Troque a senha admin após o primeiro login.')
}

main()
