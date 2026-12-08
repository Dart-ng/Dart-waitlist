const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return {
    hash: hash.toString('hex'),
    salt: salt.toString('hex'),
  };
}

async function verifyPassword(password, saltHex, hashHex) {
  if (
    typeof saltHex !== 'string' ||
    !/^[a-f0-9]{32}$/i.test(saltHex) ||
    typeof hashHex !== 'string' ||
    !/^[a-f0-9]{128}$/i.test(hashHex)
  ) {
    return false;
  }

  const expectedHash = Buffer.from(hashHex, 'hex');
  const actualHash = await scrypt(password, Buffer.from(saltHex, 'hex'), KEY_LENGTH);
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

module.exports = { hashPassword, verifyPassword };
