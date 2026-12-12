// Menghapus akun + data yang dibuat test kontrak (nama "Contract Teacher"/"Contract Student").
// Dijalankan otomatis oleh tests/conftest.py setelah suite selesai.
import { existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const sql = neon(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
const ids = (await sql`SELECT id FROM users WHERE name IN ('Contract Teacher', 'Contract Student')`).map((row) => Number(row.id));

if (ids.length) {
  await sql.transaction((tx) => [
    tx`DELETE FROM results WHERE assignment_id IN (SELECT id FROM assignments WHERE student_id = ANY(${ids}) OR quiz_id IN (SELECT id FROM quizzes WHERE teacher_id = ANY(${ids})))`,
    tx`DELETE FROM attempts WHERE student_id = ANY(${ids}) OR assignment_id IN (SELECT id FROM assignments WHERE quiz_id IN (SELECT id FROM quizzes WHERE teacher_id = ANY(${ids})))`,
    tx`DELETE FROM assignments WHERE student_id = ANY(${ids}) OR quiz_id IN (SELECT id FROM quizzes WHERE teacher_id = ANY(${ids}))`,
    tx`DELETE FROM quizzes WHERE teacher_id = ANY(${ids})`,
    tx`DELETE FROM sessions WHERE user_id = ANY(${ids})`,
    tx`DELETE FROM users WHERE id = ANY(${ids})`,
  ]);
}
await sql`DELETE FROM rate_limits WHERE reset_at < ${Math.floor(Date.now() / 1000)} - 3600`;
console.log(`Bersih: ${ids.length} akun test dihapus.`);
