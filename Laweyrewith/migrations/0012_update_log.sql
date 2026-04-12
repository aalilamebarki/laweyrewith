-- جدول سجل التحديثات التلقائية
CREATE TABLE IF NOT EXISTS update_log (
  id            SERIAL PRIMARY KEY,
  version       VARCHAR(20)  NOT NULL,
  status        VARCHAR(20)  NOT NULL DEFAULT 'pending',
  output        TEXT,
  applied_by    UUID,
  applied_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_update_log_applied_at ON update_log(applied_at DESC);
