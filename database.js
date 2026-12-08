const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const WAITLIST_QUEUE_LOCK_ID = 707301;
const DATABASE_SCHEMA_LOCK_ID = 707302;

function toPostgresPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeRow(row) {
  if (!row) return row;
  if (row.expires_at !== undefined && row.expires_at !== null) {
    row.expires_at = Number(row.expires_at);
  }
  return row;
}

class AppDatabase {
  constructor({ databaseUrl, databasePath }) {
    this.isPostgres = Boolean(databaseUrl);
    this.sqlite = null;
    this.pool = null;

    if (this.isPostgres) {
      const connectionUrl = new URL(databaseUrl);
      connectionUrl.searchParams.set('sslmode', 'no-verify');
      const poolOptions = {
        connectionString: connectionUrl.toString(),
        connectionTimeoutMillis: 10000,
        ssl: {
          rejectUnauthorized: false,
        },
      };
      if (process.env.VERCEL === '1') {
        poolOptions.max = 1;
      }
      this.pool = new Pool(poolOptions);
      this.pool.on('error', (error) => {
        console.error('Unexpected PostgreSQL pool error:', error.name || 'Error');
      });
    } else {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
      const Database = require('better-sqlite3');
      this.sqlite = new Database(databasePath);
      this.sqlite.pragma('foreign_keys = ON');
    }
  }

  async initialize() {
    if (this.isPostgres) {
      const schema = fs.readFileSync(path.join(__dirname, 'migrations', '001_postgres.sql'), 'utf8');
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1)', [DATABASE_SCHEMA_LOCK_ID]);
        await client.query(schema);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      await this.pool.query('SELECT 1');
      return;
    }

    const userColumns = this.sqlite.pragma('table_info(users)');
    if (!userColumns.length) {
      throw new Error('The users table is missing from the configured SQLite database.');
    }
    if (!userColumns.some((column) => column.name === 'google_sub')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
    }
    if (!userColumns.some((column) => column.name === 'google_picture_url')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN google_picture_url TEXT');
    }
    if (!userColumns.some((column) => column.name === 'password_hash')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
    }
    if (!userColumns.some((column) => column.name === 'password_salt')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN password_salt TEXT');
    }
    if (!userColumns.some((column) => column.name === 'legal_accepted_at')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN legal_accepted_at TEXT');
    }
    if (!userColumns.some((column) => column.name === 'legal_version')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN legal_version TEXT');
    }
    if (!userColumns.some((column) => column.name === 'marketing_email_opt_in')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN marketing_email_opt_in INTEGER NOT NULL DEFAULT 0');
    }
    if (!userColumns.some((column) => column.name === 'marketing_email_opt_in_at')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN marketing_email_opt_in_at TEXT');
    }
    if (!userColumns.some((column) => column.name === 'marketing_email_opt_out_at')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN marketing_email_opt_out_at TEXT');
    }
    if (!userColumns.some((column) => column.name === 'launch_status')) {
      this.sqlite.exec("ALTER TABLE users ADD COLUMN launch_status TEXT NOT NULL DEFAULT 'waitlisted'");
    }
    if (!userColumns.some((column) => column.name === 'launch_invited_at')) {
      this.sqlite.exec('ALTER TABLE users ADD COLUMN launch_invited_at TEXT');
    }
    this.sqlite.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique ON users(google_sub) WHERE google_sub IS NOT NULL');
    this.sqlite.exec('CREATE INDEX IF NOT EXISTS users_marketing_opt_in_index ON users(marketing_email_opt_in)');

    const oauthStateColumns = this.sqlite.pragma('table_info(oauth_states)');
    if (oauthStateColumns.length) {
      if (!oauthStateColumns.some((column) => column.name === 'legal_accepted_at')) {
        this.sqlite.exec('ALTER TABLE oauth_states ADD COLUMN legal_accepted_at TEXT');
      }
      if (!oauthStateColumns.some((column) => column.name === 'legal_version')) {
        this.sqlite.exec('ALTER TABLE oauth_states ADD COLUMN legal_version TEXT');
      }
      if (!oauthStateColumns.some((column) => column.name === 'marketing_email_opt_in')) {
        this.sqlite.exec('ALTER TABLE oauth_states ADD COLUMN marketing_email_opt_in INTEGER NOT NULL DEFAULT 0');
      }
      if (!oauthStateColumns.some((column) => column.name === 'interest')) {
        this.sqlite.exec("ALTER TABLE oauth_states ADD COLUMN interest TEXT NOT NULL DEFAULT 'unspecified'");
      }
      if (!oauthStateColumns.some((column) => column.name === 'return_to')) {
        this.sqlite.exec('ALTER TABLE oauth_states ADD COLUMN return_to TEXT');
      }
      if (!oauthStateColumns.some((column) => column.name === 'intent')) {
        this.sqlite.exec("ALTER TABLE oauth_states ADD COLUMN intent TEXT NOT NULL DEFAULT 'signup'");
      }
    }

    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        message TEXT NOT NULL,
        subject TEXT,
        sent_count INTEGER NOT NULL DEFAULT 0,
        campaign_name TEXT,
        heading TEXT,
        button_text TEXT,
        button_url TEXT,
        footer TEXT,
        html_body TEXT,
        template_id INTEGER,
        created_at TEXT NOT NULL
      )
    `);
    const announcementColumns = this.sqlite.pragma('table_info(announcements)');
    if (announcementColumns.length) {
      if (!announcementColumns.some((column) => column.name === 'subject')) {
        this.sqlite.exec('ALTER TABLE announcements ADD COLUMN subject TEXT');
      }
      if (!announcementColumns.some((column) => column.name === 'sent_count')) {
        this.sqlite.exec('ALTER TABLE announcements ADD COLUMN sent_count INTEGER NOT NULL DEFAULT 0');
      }
      for (const [name, definition] of [
        ['campaign_name', 'TEXT'],
        ['heading', 'TEXT'],
        ['button_text', 'TEXT'],
        ['button_url', 'TEXT'],
        ['footer', 'TEXT'],
        ['html_body', 'TEXT'],
        ['template_id', 'INTEGER'],
      ]) {
        if (!announcementColumns.some((column) => column.name === name)) {
          this.sqlite.exec(`ALTER TABLE announcements ADD COLUMN ${name} ${definition}`);
        }
      }
    }
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS email_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        heading TEXT NOT NULL,
        message TEXT NOT NULL,
        button_text TEXT,
        button_url TEXT,
        footer TEXT,
        html_body TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    const emailTemplateColumns = this.sqlite.pragma('table_info(email_templates)');
    if (!emailTemplateColumns.some((column) => column.name === 'html_body')) {
      this.sqlite.exec('ALTER TABLE email_templates ADD COLUMN html_body TEXT');
    }
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS email_template_images (
        id TEXT PRIMARY KEY,
        content_type TEXT NOT NULL,
        image_data BLOB NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS email_events (
        event_key TEXT PRIMARY KEY,
        email_type TEXT NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL,
        provider_id TEXT,
        error_code TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sent_at TEXT
      )
    `);
  }

  async get(sql, parameters = [], client = null) {
    if (this.isPostgres) {
      const result = await (client || this.pool).query(toPostgresPlaceholders(sql), parameters);
      return normalizeRow(result.rows[0]);
    }
    return this.sqlite.prepare(sql).get(...parameters);
  }

  async all(sql, parameters = [], client = null) {
    if (this.isPostgres) {
      const result = await (client || this.pool).query(toPostgresPlaceholders(sql), parameters);
      return result.rows.map(normalizeRow);
    }
    return this.sqlite.prepare(sql).all(...parameters);
  }

  async run(sql, parameters = [], client = null) {
    if (this.isPostgres) {
      return (client || this.pool).query(toPostgresPlaceholders(sql), parameters);
    }
    return this.sqlite.prepare(sql).run(...parameters);
  }

  async nextQueueNumber(client = null) {
    if (this.isPostgres) {
      if (!client) {
        throw new Error('PostgreSQL queue positions must be allocated inside a transaction.');
      }
      await client.query('SELECT pg_advisory_xact_lock($1)', [WAITLIST_QUEUE_LOCK_ID]);
      const row = await this.get('SELECT COALESCE(MAX(queue_number), 0) + 1 AS next FROM users', [], client);
      return Number(row.next);
    }
    return this.sqlite.prepare('SELECT COALESCE(MAX(queue_number), 0) + 1 AS next FROM users').get().next;
  }

  async transaction(callback) {
    if (!this.isPostgres) {
      throw new Error('Asynchronous transactions are only available for PostgreSQL.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  sqliteTransaction(callback) {
    if (this.isPostgres) {
      throw new Error('Synchronous transactions are only available for SQLite.');
    }
    return this.sqlite.transaction(callback)();
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
    } else if (this.sqlite) {
      this.sqlite.close();
    }
  }
}

module.exports = { AppDatabase, toPostgresPlaceholders };
