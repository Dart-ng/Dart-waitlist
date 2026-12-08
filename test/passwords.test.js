const assert = require('node:assert/strict');
const test = require('node:test');
const { hashPassword, verifyPassword } = require('../passwords');

test('password hashes are salted and verify only the matching password', async () => {
  const first = await hashPassword('correct horse battery staple');
  const second = await hashPassword('correct horse battery staple');

  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
  assert.equal(await verifyPassword('correct horse battery staple', first.salt, first.hash), true);
  assert.equal(await verifyPassword('wrong password', first.salt, first.hash), false);
  assert.equal(await verifyPassword('correct horse battery staple', 'bad-salt', first.hash), false);
});
