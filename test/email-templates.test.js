const assert = require('node:assert/strict');
const test = require('node:test');
const { normalizeEmailTemplate, personalizeEmailTemplate } = require('../email-templates');

const validTemplate = {
  name: 'Launch update',
  subject: 'Your DART update',
  heading: 'Hello {{firstName}}',
  message: 'Hi {{name}}, your place is {{queueNumber}}.',
  buttonText: 'Visit DART',
  buttonUrl: 'https://dart.ng',
  footer: 'Use code {{referralCode}}',
};

test('email templates validate safe links and personalize supported fields', () => {
  const template = normalizeEmailTemplate(validTemplate);
  assert.deepEqual(personalizeEmailTemplate(template, {
    name: 'Ada Okafor',
    email: 'ada@example.com',
    queueNumber: 14,
    referralCode: 'ADA14',
  }), {
    subject: 'Your DART update',
    heading: 'Hello Ada',
    paragraphs: ['Hi Ada Okafor, your place is 14.'],
    buttonText: 'Visit DART',
    buttonUrl: 'https://dart.ng',
    footer: 'Use code ADA14',
    htmlBody: '',
    text: 'Hi Ada Okafor, your place is 14.',
  });
});

test('email campaigns personalize referral points, signup bonus, naira value, earning rate, and invite link', () => {
  const template = normalizeEmailTemplate({
    name: 'Referral rewards',
    subject: '{{referralPoints}} points with DART',
    heading: 'Your referral balance',
    message: 'You have {{referralPoints}} points, valued at an estimated ₦{{referralValueNaira}}.',
    htmlBody: '<p>{{referralPoints}} pts · ₦{{referralValueNaira}}</p><p>{{refereeBonusPoints}} welcome points · joined via referral: {{joinedThroughReferral}}</p><a href="{{referralUrl}}">Share your link</a><p>{{pointsPerReferral}} pts per referral · ₦{{nairaPerPoint}} per point</p>',
  });
  const personalized = personalizeEmailTemplate(template, {
    name: 'Ada Okafor',
    referralCount: 3,
    usedReferralLink: true,
    referralUrl: 'https://dart.ng/signup.html?ref=ADA&source=email',
  });

  assert.equal(personalized.subject, '9 points with DART');
  assert.match(personalized.text, /9 points, valued at an estimated ₦450/);
  assert.match(personalized.htmlBody, /9 pts · ₦450/);
  assert.match(personalized.htmlBody, /3 welcome points · joined via referral: yes/);
  assert.match(personalized.htmlBody, /href="https:\/\/dart\.ng\/signup\.html\?ref=ADA&amp;source=email"/);
  assert.match(personalized.htmlBody, /2 pts per referral · ₦50 per point/);
});

test('email templates reject unsafe links and unknown personalization fields', () => {
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, buttonUrl: 'javascript:alert(1)' }), /must use HTTPS/);
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, buttonUrl: 'http://localhost:3000' }), /must use HTTPS/);
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, buttonUrl: 'https://user:pass@dart.ng' }), /must use HTTPS/);
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, buttonUrl: 'https://dart.ng/{{referralCode}}' }), /not supported in the button URL/);
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, message: 'Hello {{secret}}' }), /Unsupported template variable/);
  assert.throws(() => normalizeEmailTemplate({ ...validTemplate, buttonText: '' }), /both a button label and URL/);
});

test('HTML templates personalize safely and derive a plain-text fallback', () => {
  const template = normalizeEmailTemplate({
    name: 'HTML welcome',
    subject: 'Welcome {{firstName}}',
    htmlBody: '<html><body><p>Hello {{name}}</p><a href="{{unsubscribeUrl}}">Unsubscribe</a></body></html>',
  });
  const personalized = personalizeEmailTemplate(template, {
    name: 'Ada <Okafor>',
    email: 'ada@example.com',
    queueNumber: 14,
    referralCode: 'ADA14',
  });

  assert.match(personalized.htmlBody, /Hello Ada &lt;Okafor&gt;/);
  assert.match(personalized.htmlBody, /href="\{\{unsubscribeUrl\}\}"/);
  assert.equal(personalized.subject, 'Welcome Ada');
  assert.match(personalized.text, /Hello Ada <Okafor>/);
});

test('HTML templates reject executable markup and unsupported variables', () => {
  assert.throws(() => normalizeEmailTemplate({
    name: 'Unsafe',
    subject: 'Unsafe',
    htmlBody: '<html><body><script>alert(1)</script><p>Hello</p></body></html>',
  }), /cannot include scripts/);
  assert.throws(() => normalizeEmailTemplate({
    name: 'Unknown variable',
    subject: 'Hello',
    htmlBody: '<p>Hello {{unknown}}</p>',
  }), /Unsupported template variable/);
});

test('personalized subject lines strip header control characters', () => {
  const template = normalizeEmailTemplate({ ...validTemplate, subject: 'Update for {{name}}' });
  assert.equal(personalizeEmailTemplate(template, { name: 'Ada\r\nBcc: other@example.com' }).subject, 'Update for Ada Bcc: other@example.com');
});
