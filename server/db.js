const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = process.env.DB_PORT || 3306;
const DB_USER = process.env.DB_USER || 'root';
const DB_PASS = process.env.DB_PASS || '0000';
const DB_NAME = process.env.DB_NAME || 'estacionamiento';

const exported = { pool: null };

async function ensureDatabase() {
  // connect without database to create it if missing
  const conn = await mysql.createConnection({ host: DB_HOST, port: DB_PORT, user: DB_USER, password: DB_PASS });
  // use a single backtick escaped in the template literal
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();

  // create a pool that connects to the database we just ensured
  exported.pool = mysql.createPool({ host: DB_HOST, port: DB_PORT, user: DB_USER, password: DB_PASS, database: DB_NAME, waitForConnections: true, connectionLimit: 10 });

  // ensure tables by running schema.sql
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const statements = schema.split(/;\s*\n/).map(s => s.trim()).filter(Boolean);
  for (const s of statements) {
    await exported.pool.query(s);
  }

  // ensure vehicle columns exist (for existing DBs)
  const cols = await exported.pool.query("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vehicles'", [DB_NAME]);
  const existing = (cols[0] || []).map(r => r.COLUMN_NAME);
  if (!existing.includes('entry_time')) {
    await exported.pool.query("ALTER TABLE vehicles ADD COLUMN entry_time DATETIME DEFAULT CURRENT_TIMESTAMP");
  }
  if (!existing.includes('exit_time')) {
    await exported.pool.query("ALTER TABLE vehicles ADD COLUMN exit_time DATETIME DEFAULT NULL");
  }
  if (!existing.includes('price')) {
    await exported.pool.query("ALTER TABLE vehicles ADD COLUMN price DECIMAL(10,2) DEFAULT NULL");
  }
  // ensure propietario column exists; if older DB used owner_id, migrate names
  if (!existing.includes('propietario')) {
    await exported.pool.query("ALTER TABLE vehicles ADD COLUMN propietario VARCHAR(150) DEFAULT NULL");
  }
  // if owner_id exists, try to migrate values into propietario then drop FK/column
  if (existing.includes('owner_id')) {
    try {
      // copy owner names into propietario where possible
      await exported.pool.query("UPDATE vehicles v LEFT JOIN users u ON v.owner_id = u.id SET v.propietario = u.name WHERE v.propietario IS NULL OR v.propietario = ''");

      // find FK constraint name for owner_id (if any)
      const [fkRows] = await exported.pool.query("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vehicles' AND COLUMN_NAME = 'owner_id' AND REFERENCED_TABLE_NAME IS NOT NULL", [DB_NAME]);
      if (Array.isArray(fkRows) && fkRows.length) {
        const fkName = fkRows[0].CONSTRAINT_NAME;
        try {
          await exported.pool.query(`ALTER TABLE vehicles DROP FOREIGN KEY \`${fkName}\``);
        } catch (e) { /* ignore if cannot drop */ }
      }

      // finally drop the owner_id column
      try {
        await exported.pool.query('ALTER TABLE vehicles DROP COLUMN owner_id');
      } catch (e) { /* ignore if cannot drop */ }
    } catch (e) {
      console.warn('Error migrando owner_id -> propietario', e);
    }
  }
}

exported.ensureDatabase = ensureDatabase;
module.exports = exported;
