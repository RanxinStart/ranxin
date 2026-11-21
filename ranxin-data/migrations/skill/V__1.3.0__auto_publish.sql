CREATE TABLE IF NOT EXISTS skill_publish_settings (
    singleton BOOLEAN PRIMARY KEY CHECK (singleton),
    auto_publish BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by INTEGER,
    CHECK (NOT auto_publish OR updated_by IS NOT NULL)
);
INSERT INTO skill_publish_settings (singleton) VALUES (TRUE)
ON CONFLICT (singleton) DO NOTHING;
