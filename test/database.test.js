const assert = require('node:assert/strict');
const test = require('node:test');
const { AppDatabase, toPostgresPlaceholders } = require('../database');

test('PostgreSQL placeholders are numbered in query order', () => {
  assert.equal(
    toPostgresPlaceholders('SELECT * FROM users WHERE email = ? AND queue_number < ?'),
    'SELECT * FROM users WHERE email = $1 AND queue_number < $2',
  );
});

test('PostgreSQL pool uses SSL and a single connection on Vercel', async (t) => {
  const previousVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  t.after(() => {
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  });

  const database = new AppDatabase({
    databaseUrl: 'postgres://test:test@127.0.0.1:1/test',
    databasePath: ':memory:',
  });
  t.after(() => database.close());

  const connectionUrl = new URL(database.pool.options.connectionString);
  assert.equal(connectionUrl.searchParams.get('sslmode'), 'no-verify');
  assert.equal(database.pool.options.max, 1);
  assert.equal(database.pool.options.connectionTimeoutMillis, 10000);
});

test('SQLite fallback initializes the existing schema and assigns the next queue number', async (t) => {
  const database = new AppDatabase({ databasePath: ':memory:' });
  t.after(() => database.close());
  database.sqlite.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, queue_number INTEGER, google_sub TEXT, google_picture_url TEXT)');
  database.sqlite.exec('CREATE TABLE oauth_states (state_hash TEXT PRIMARY KEY, referral_code TEXT, expires_at INTEGER)');
  database.sqlite.exec('CREATE TABLE announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, message TEXT NOT NULL, created_at TEXT NOT NULL)');
  database.sqlite.exec('CREATE TABLE email_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, subject TEXT NOT NULL, heading TEXT NOT NULL, message TEXT NOT NULL, button_text TEXT, button_url TEXT, footer TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)');

  await database.initialize();
  await database.run('INSERT INTO users (id, queue_number) VALUES (?, ?)', [1, 1]);

  assert.equal(await database.nextQueueNumber(), 2);
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'password_hash'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'password_salt'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'legal_accepted_at'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'legal_version'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'marketing_email_opt_in'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'marketing_email_opt_out_at'));
  assert.ok(database.sqlite.pragma('table_info(users)').some((column) => column.name === 'launch_status'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'legal_accepted_at'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'legal_version'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'marketing_email_opt_in'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'interest'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'return_to'));
  assert.ok(database.sqlite.pragma('table_info(oauth_states)').some((column) => column.name === 'intent'));
  assert.ok(database.sqlite.pragma('table_info(announcements)').some((column) => column.name === 'subject'));
  assert.ok(database.sqlite.pragma('table_info(announcements)').some((column) => column.name === 'campaign_name'));
  assert.ok(database.sqlite.pragma('table_info(announcements)').some((column) => column.name === 'button_text'));
  assert.ok(database.sqlite.pragma('table_info(announcements)').some((column) => column.name === 'html_body'));
  assert.ok(database.sqlite.pragma('table_info(email_templates)').some((column) => column.name === 'button_url'));
  assert.ok(database.sqlite.pragma('table_info(email_templates)').some((column) => column.name === 'html_body'));
  assert.ok(database.sqlite.pragma('table_info(email_template_images)').some((column) => column.name === 'image_data'));
  assert.ok(database.sqlite.pragma('table_info(email_events)').some((column) => column.name === 'status'));
});

test('PostgreSQL queue allocation takes a transaction lock before reading the maximum', async (t) => {
  const database = new AppDatabase({
    databaseUrl: 'postgres://test:test@127.0.0.1:1/test',
    databasePath: ':memory:',
  });
  t.after(() => database.close());
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.includes('pg_advisory_xact_lock')) return { rows: [] };
      return { rows: [{ next: '12' }] };
    },
  };

  assert.equal(await database.nextQueueNumber(client), 12);
  assert.match(statements[0], /pg_advisory_xact_lock/);
  assert.match(statements[1], /MAX\(queue_number\)/);
});
