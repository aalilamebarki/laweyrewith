import { dbQuery } from "../server/lib/neonDb.js";

async function migrate() {
  try {
    await dbQuery("ALTER TABLE cases ADD COLUMN IF NOT EXISTS linked_case_id UUID REFERENCES cases(id) ON DELETE SET NULL", []);
    console.log("✅ linked_case_id column added");
    await dbQuery("CREATE INDEX IF NOT EXISTS idx_cases_linked_case_id ON cases(linked_case_id)", []);
    console.log("✅ index created");
  } catch (e: any) {
    console.error("❌", e.message);
  }
  process.exit(0);
}
migrate();
