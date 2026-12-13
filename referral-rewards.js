const REFERRAL_POINTS_PER_SIGNUP = 2;
const REFEREE_SIGNUP_BONUS_POINTS = 3;
const NAIRA_PER_POINT = 50;

function getReferralRewards(referralCount, usedReferralLink = false) {
  const count = Number(referralCount);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Referral count must be a non-negative safe integer.');
  }
  if (typeof usedReferralLink !== 'boolean') {
    throw new Error('Referral-link status must be a boolean.');
  }

  const referralPoints = count * REFERRAL_POINTS_PER_SIGNUP;
  const signupBonusPoints = usedReferralLink ? REFEREE_SIGNUP_BONUS_POINTS : 0;
  const points = referralPoints + signupBonusPoints;
  const rewardValueNaira = points * NAIRA_PER_POINT;
  if (!Number.isSafeInteger(rewardValueNaira)) {
    throw new Error('Referral reward value exceeds the supported range.');
  }

  return { points, referralPoints, signupBonusPoints, rewardValueNaira };
}

module.exports = {
  getReferralRewards,
  NAIRA_PER_POINT,
  REFEREE_SIGNUP_BONUS_POINTS,
  REFERRAL_POINTS_PER_SIGNUP,
};
