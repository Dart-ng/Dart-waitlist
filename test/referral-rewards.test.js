const assert = require('node:assert/strict');
const test = require('node:test');
const { getReferralRewards } = require('../referral-rewards');

test('referral rewards convert existing and new referrals consistently', () => {
  assert.deepEqual(getReferralRewards(0), {
    points: 0,
    referralPoints: 0,
    signupBonusPoints: 0,
    rewardValueNaira: 0,
  });
  assert.deepEqual(getReferralRewards(1), {
    points: 2,
    referralPoints: 2,
    signupBonusPoints: 0,
    rewardValueNaira: 100,
  });
  assert.deepEqual(getReferralRewards(5), {
    points: 10,
    referralPoints: 10,
    signupBonusPoints: 0,
    rewardValueNaira: 500,
  });
});

test('members who completed signup through a referral link receive a one-time 3-point bonus', () => {
  assert.deepEqual(getReferralRewards(0, true), {
    points: 3,
    referralPoints: 0,
    signupBonusPoints: 3,
    rewardValueNaira: 150,
  });
  assert.deepEqual(getReferralRewards(2, true), {
    points: 7,
    referralPoints: 4,
    signupBonusPoints: 3,
    rewardValueNaira: 350,
  });
});

test('referral rewards reject invalid counts and unsafe values', () => {
  assert.throws(() => getReferralRewards(-1), /non-negative safe integer/);
  assert.throws(() => getReferralRewards(Number.MAX_SAFE_INTEGER), /exceeds the supported range/);
  assert.throws(() => getReferralRewards(0, 1), /must be a boolean/);
});
