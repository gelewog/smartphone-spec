-- Enable pg_trgm extension for trigram-based fuzzy search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Fuzzy indexes on model & canonicalName using trigram
CREATE INDEX IF NOT EXISTS idx_device_model_gin ON "Device" USING gin (model gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_device_canonical_name_gin ON "Device" USING gin (canonical_name gin_trgm_ops);

-- Fuzzy index on brand name via join isn't directly possible, but we can index it
-- separately. For now, the existing B-tree + LIKE insensitive handles brand search adequately.
