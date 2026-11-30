#!/usr/bin/env bash
set -uo pipefail

source /root/pyr-migration-export/.target.env

echo "=== EXTRACTING DATA ROWS FOR storage.objects ==="
# Extract only the data block from storage_objects.sql
sed -n '/^COPY storage\.objects/,/^\./p' /root/pyr-migration-export/storage_objects.sql > /root/pyr-migration-export/clean_storage_objects.sql

echo "Data lines: $(wc -l < /root/pyr-migration-export/clean_storage_objects.sql)"

# Modify clean_storage_objects.sql to insert into objects_stage instead of storage.objects
sed -i 's/COPY storage\.objects/COPY objects_stage/' /root/pyr-migration-export/clean_storage_objects.sql

cat << 'SQL' > /root/pyr-migration-export/run_storage_import.sql
SET session_replication_role = 'replica';
CREATE TEMP TABLE objects_stage (LIKE storage.objects INCLUDING ALL);

\i /root/pyr-migration-export/clean_storage_objects.sql

INSERT INTO storage.objects (
    id, bucket_id, name, owner, created_at, updated_at, last_accessed_at, metadata, version, owner_id, user_metadata, archived_at, is_delete_marker, is_versioned
)
SELECT 
    s.id, s.bucket_id, s.name, s.owner, s.created_at, s.updated_at, s.last_accessed_at, s.metadata, s.version, s.owner_id, s.user_metadata, s.archived_at, s.is_delete_marker, s.is_versioned
FROM objects_stage s
WHERE NOT EXISTS (
    SELECT 1 FROM storage.objects o 
    WHERE o.id = s.id OR (o.bucket_id = s.bucket_id AND o.name = s.name)
);

DROP TABLE objects_stage;
SQL

echo "=== RUNNING STORAGE OBJECTS IMPORT ==="
psql "$TARGET_DB_URL" -f /root/pyr-migration-export/run_storage_import.sql

echo "=== TARGET STORAGE OBJECTS ROW COUNT BY BUCKET ==="
psql "$TARGET_DB_URL" -c "SELECT bucket_id, count(*) FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id;"


