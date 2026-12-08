const assert = require('node:assert/strict');
const test = require('node:test');
const { createCustomEmailContent, createEmailContent } = require('../email-service');

test('email content escapes user-provided values and includes optional unsubscribe links', () => {
  const content = createEmailContent({
    name: '<img src=x onerror=alert(1)>',
    heading: 'DART updates',
    paragraphs: ['A <script> tag is not markup.'],
    unsubscribeUrl: 'https://dart.ng/email/unsubscribe?user=1&token=abc',
    brandLogoUrl: 'https://dart.ng/assets/logo.svg',
  });

  test('custom HTML email preserves its design and safely adds the signed unsubscribe link', () => {
    const content = createCustomEmailContent({
      htmlBody: '<html><body><p>Hi Ada</p><a href="{{unsubscribeUrl}}">Unsubscribe</a></body></html>',
      text: 'Hi Ada\n\n{{unsubscribeUrl}}',
      unsubscribeUrl: 'https://dart.ng/email/unsubscribe?user=1&token=abc',
    });

    assert.match(content.html, /<p>Hi Ada<\/p>/);
    assert.match(content.html, /href="https:\/\/dart\.ng\/email\/unsubscribe\?user=1&amp;token=abc"/);
    assert.doesNotMatch(content.html, /You received this because/);
    assert.match(content.text, /https:\/\/dart\.ng\/email\/unsubscribe\?user=1&token=abc/);
  });

  test('custom HTML email appends an unsubscribe link when the template omits the placeholder', () => {
    const content = createCustomEmailContent({
      htmlBody: '<html><body><p>DART news</p></body></html>',
      text: 'DART news',
      unsubscribeUrl: 'https://dart.ng/email/unsubscribe?user=2&token=def',
    });

    assert.match(content.html, /DART news<\/p><p style="margin:28px/);
    assert.match(content.html, /href="https:\/\/dart\.ng\/email\/unsubscribe\?user=2&amp;token=def"/);
    assert.match(content.text, /Unsubscribe: https:\/\/dart\.ng\/email\/unsubscribe\?user=2&token=def/);
  });

  assert.match(content.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(content.html, /A &lt;script&gt; tag is not markup\./);
  assert.match(content.html, /href="https:\/\/dart\.ng\/email\/unsubscribe\?user=1&amp;token=abc"/);
  assert.match(content.html, /alt="DART\.ng"/);
  assert.match(content.text, /Unsubscribe: https:\/\/dart\.ng\/email\/unsubscribe/);
});
