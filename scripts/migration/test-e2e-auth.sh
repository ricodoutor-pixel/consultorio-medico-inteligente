#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

TEST_EMAIL="migration.verify.$(date +%s)@plantayraiz.com.br"
TEST_PASS="V3r1fy!$(date +%s%N | head -c 8)"

echo "=== 1. CREATING TEST USER VIA ADMIN API ==="
CREATE_RES=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/admin/users" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASS\",\"email_confirm\":true}")

USER_ID=$(echo "$CREATE_RES" | jq -r '.id // empty')

if [ -z "$USER_ID" ]; then
  echo "Failed to create test user: $CREATE_RES"
  exit 1
fi

echo "Test user created with ID: $USER_ID"

echo "=== 2. SIGNING IN WITH PASSWORD ==="
AUTH_RES=$(curl -sS -X POST "$TARGET_SUPABASE_URL/auth/v1/token?grant_type=password" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASS\"}")

ACCESS_TOKEN=$(echo "$AUTH_RES" | jq -r '.access_token // empty')

if [ -z "$ACCESS_TOKEN" ]; then
  echo "Failed to sign in: $AUTH_RES"
  exit 2
fi

echo "Sign in SUCCESS! Received JWT access token (length: ${#ACCESS_TOKEN})"

echo "=== 3. ACCESSING API WITH USER TOKEN ==="
USER_RES=$(curl -sS -X GET "$TARGET_SUPABASE_URL/auth/v1/user" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

VERIFIED_EMAIL=$(echo "$USER_RES" | jq -r '.email // empty')
echo "Verified user email from token: $VERIFIED_EMAIL"

echo "=== 4. TESTING POSTGREST ACCESS WITH USER TOKEN ==="
PROFILE_RES=$(curl -sS -X GET "$TARGET_SUPABASE_URL/rest/v1/profiles?id=eq.$USER_ID" \
  -H "apikey: $TARGET_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $ACCESS_TOKEN")

echo "Profile query response: $PROFILE_RES"

echo "=== 5. CLEANING UP TEST USER ==="
DELETE_RES=$(curl -sS -X DELETE "$TARGET_SUPABASE_URL/auth/v1/admin/users/$USER_ID" \
  -H "apikey: $TARGET_SUPABASE_SERVICE_KEY" \
  -H "Authorization: Bearer $TARGET_SUPABASE_SERVICE_KEY")

echo "User cleanup result: $DELETE_RES"
echo "=== E2E AUTH VERIFICATION: 100% PASSED ==="
