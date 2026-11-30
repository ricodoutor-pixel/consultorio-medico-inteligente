#!/usr/bin/env bash
set -uo pipefail

ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNobWJ3ZGp1ZGR2cXVzendrdnVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyOTE4MDksImV4cCI6MjA4Nzg2NzgwOX0.wGL0NQi2gKWyiC4L1ca1xxzSvEbvq2Uc8jvM7XOH9xQ"
URL="https://shmbwdjuddvquszwkvuq.supabase.co/storage/v1/object/doctor-kyc-documents/test-upload/test.txt"

echo "=== PUBLIC FETCH ==="
curl -s -I "https://shmbwdjuddvquszwkvuq.supabase.co/storage/v1/object/public/doctor-kyc-documents/test-upload/test.txt" | head -n 5

echo "=== AUTHENTICATED FETCH WITH ANON KEY ==="
curl -s -I -H "apikey: $ANON" -H "Authorization: Bearer $ANON" "$URL" | head -n 5
