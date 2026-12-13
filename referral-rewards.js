const REFERRAL_POINTS_PER_SIGNUP = 2;
const NAIRA_PER_POINT = 50;

function getReferralRewards(referralCount) {
  const count = Number(referralCount);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Referral count must be a non-negative safe integer.');
  }

  const points = count * REFERRAL_POINTS_PER_SIGNUP;
  const rewardValueNaira = points * NAIRA_PER_POINT;
  if (!Number.isSafeInteger(rewardValueNaira)) {
    throw new Error('Referral reward value exceeds the supported range.');
  }

  return { points, rewardValueNaira };
}

module.exports = { getReferralRewards, NAIRA_PER_POINT, REFERRAL_POINTS_PER_SIGNUP };
