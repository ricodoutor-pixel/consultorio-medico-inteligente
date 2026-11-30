#!/bin/bash

# Script de Deploy Otimizado para Hostinger
# Resolve problemas de timeout, memória e cache

set -e

echo "🚀 Iniciando deploy otimizado para Hostinger..."

# 1. Limpar cache
echo "🧹 Limpando cache..."
rm -rf node_modules dist .vite

# 2. Instalar dependências com otimizações
echo "📦 Instalando dependências..."
npm install --legacy-peer-deps --prefer-offline --no-audit

# 3. Configurar variáveis de ambiente
echo "⚙️ Configurando variáveis de ambiente..."
export NODE_ENV=production
export NODE_OPTIONS="--max-old-space-size=2048"
export VITE_APP_TITLE="Planta & Raiz"
export VITE_SUPABASE_PROJECT_ID="wodtrijccrliolbsvtyk"
export VITE_SUPABASE_URL="https://wodtrijccrliolbsvtyk.supabase.co"
export VITE_SUPABASE_PUBLISHABLE_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndvZHRyaWpjY3JsaW9sYnN2dHlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NzE1NzksImV4cCI6MjExMTU0NzU3OX0.-sl7y6YvWGjMfjd1W3zgGSCfIKTLwnUMJT68zA7Y4UY"

# 4. Fazer build
echo "🔨 Fazendo build..."
npm run build

# 5. Verificar se build foi bem-sucedido
if [ -d "dist" ]; then
  echo "✅ Build concluído com sucesso!"
  ls -lah dist/
else
  echo "❌ Build falhou!"
  exit 1
fi

echo "🎉 Deploy pronto para Hostinger!"
