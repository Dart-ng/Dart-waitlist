const TEMPLATE_VARIABLES = new Set([
  'name',
  'firstName',
  'email',
  'queueNumber',
  'referralCode',
  'referralUrl',
  'referralPoints',
  'referralValueNaira',
  'pointsPerReferral',
  'refereeBonusPoints',
  'joinedThroughReferral',
  'nairaPerPoint',
  'unsubscribeUrl',
]);
const { escapeHtml } = require('./email-service');
const {
  getReferralRewards,
  NAIRA_PER_POINT,
  REFEREE_SIGNUP_BONUS_POINTS,
  REFERRAL_POINTS_PER_SIGNUP,
} = require('./referral-rewards');

function htmlToPlainText(html) {
  return String(html)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\s*br\b[^>]*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|tr|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function normalizeEmailTemplate(input) {
  const source = input && typeof input === 'object' ? input : {};
  const htmlBody = typeof source.htmlBody === 'string' ? source.htmlBody.trim() : '';
  const fields = {
    name: typeof source.name === 'string' ? source.name.trim() : '',
    subject: typeof source.subject === 'string' ? source.subject.trim() : '',
    heading: typeof source.heading === 'string' ? source.heading.trim() : '',
    message: typeof source.message === 'string' ? source.message.trim() : '',
    htmlBody,
    buttonText: typeof source.buttonText === 'string' ? source.buttonText.trim() : '',
    buttonUrl: typeof source.buttonUrl === 'string' ? source.buttonUrl.trim() : '',
    footer: typeof source.footer === 'string' ? source.footer.trim() : '',
  };

  if (!fields.name || fields.name.length > 80) {
    throw new Error('Template name is required and must be 80 characters or fewer.');
  }
  if (!fields.subject || fields.subject.length > 160 || /[\r\n]/.test(fields.subject)) {
    throw new Error('Subject is required, must be 160 characters or fewer, and cannot contain line breaks.');
  }
  if (fields.htmlBody.length > 100000) {
    throw new Error('HTML email template must be 100,000 characters or fewer.');
  }
  if (fields.htmlBody && /<\s*(script|iframe|object|embed|form|base)\b|<\s*meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh|\bon[a-z][\w:-]*\s*=|javascript\s*:/i.test(fields.htmlBody)) {
    throw new Error('HTML email templates cannot include scripts, forms, embedded pages, event handlers, or JavaScript links.');
  }
  if (fields.htmlBody) {
    fields.heading = fields.heading || fields.subject.slice(0, 120);
    fields.message = fields.message || htmlToPlainText(fields.htmlBody);
  } else if (!fields.heading || fields.heading.length > 120 || !fields.message) {
    throw new Error('Enter a heading and message, or provide an HTML email template.');
  }
  if (fields.heading.length > 120 || fields.message.length > 12000) {
    throw new Error('Email heading or plain-text fallback exceeds its character limit.');
  }
  if (fields.htmlBody && !fields.message) {
    throw new Error('Add a plain-text fallback or include readable text in the HTML template.');
  }
  if (fields.buttonText.length > 60 || fields.buttonUrl.length > 1000 || fields.footer.length > 500) {
    throw new Error('Button text, URL, or footer exceeds its character limit.');
  }
  if (Boolean(fields.buttonText) !== Boolean(fields.buttonUrl)) {
    throw new Error('Enter both a button label and URL, or leave both blank.');
  }
  if (fields.buttonUrl) {
    if (/\{\{/.test(fields.buttonUrl)) {
      throw new Error('Personalization fields are not supported in the button URL.');
    }
    let url;
    try {
      url = new URL(fields.buttonUrl);
    } catch {
      throw new Error('Button URL must be a complete HTTPS link.');
    }
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('Button URL must use HTTPS.');
    }
  }

  const values = Object.values(fields);
  for (const value of values) {
    for (const match of value.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)) {
      if (!TEMPLATE_VARIABLES.has(match[1])) {
        throw new Error(`Unsupported template variable: {{${match[1]}}}.`);
      }
    }
  }

  return fields;
}

function personalizeEmailTemplate(template, user) {
  const firstName = String(user.name || '').trim().split(/\s+/)[0] || 'there';
  const usedReferralLink = Boolean(user.usedReferralLink);
  const referralRewards = getReferralRewards(user.referralCount ?? 0, usedReferralLink);
  const values = {
    name: String(user.name || 'there'),
    firstName,
    email: String(user.email || ''),
    queueNumber: String(user.queueNumber || ''),
    referralCode: String(user.referralCode || ''),
    referralUrl: String(user.referralUrl || ''),
    referralPoints: referralRewards.points.toLocaleString('en-NG'),
    referralValueNaira: referralRewards.rewardValueNaira.toLocaleString('en-NG'),
    pointsPerReferral: String(REFERRAL_POINTS_PER_SIGNUP),
    refereeBonusPoints: String(usedReferralLink ? REFEREE_SIGNUP_BONUS_POINTS : 0),
    joinedThroughReferral: usedReferralLink ? 'yes' : 'no',
    nairaPerPoint: String(NAIRA_PER_POINT),
    unsubscribeUrl: '{{unsubscribeUrl}}',
  };
  const interpolate = (value, encode = (text) => text) => String(value || '')
    .replace(/\{\{\s*(name|firstName|email|queueNumber|referralCode|referralUrl|referralPoints|referralValueNaira|pointsPerReferral|refereeBonusPoints|joinedThroughReferral|nairaPerPoint|unsubscribeUrl)\s*\}\}/g, (_match, key) => (
      key === 'unsubscribeUrl' ? values[key] : encode(values[key])
    ));
  const htmlBody = interpolate(template.htmlBody, escapeHtml);
  const message = interpolate(template.message);
  return {
    subject: interpolate(template.subject).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160),
    heading: interpolate(template.heading),
    paragraphs: message.split(/\r?\n\s*\r?\n/).filter(Boolean),
    buttonText: interpolate(template.buttonText),
    buttonUrl: template.buttonUrl,
    footer: interpolate(template.footer),
    htmlBody,
    text: message,
  };
}

module.exports = { htmlToPlainText, normalizeEmailTemplate, personalizeEmailTemplate };
