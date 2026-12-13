const assert = require('node:assert/strict');
const test = require('node:test');
const { getReferralRewards } = require('../referral-rewards');

test('referral rewards convert existing and new referrals consistently', () => {
  assert.deepEqual(getReferralRewards(0), { points: 0, rewardValueNaira: 0 });
  assert.deepEqual(getReferralRewards(1), { points: 2, rewardValueNaira: 100 });
  assert.deepEqual(getReferralRewards(5), { points: 10, rewardValueNaira: 500 });
});

test('referral rewards reject invalid counts and unsafe values', () => {
  assert.throws(() => getReferralRewards(-1), /non-negative safe integer/);
  assert.throws(() => getReferralRewards(Number.MAX_SAFE_INTEGER), /exceeds the supported range/);
});
