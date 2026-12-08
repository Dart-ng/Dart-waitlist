const assert = require('node:assert/strict');
const test = require('node:test');
const { createEmailContent } = require('../email-service');

test('email content escapes user-provided values and includes optional unsubscribe links', () => {
  const content = createEmailContent({
    name: '<img src=x onerror=alert(1)>',
    heading: 'DART updates',
    paragraphs: ['A <script> tag is not markup.'],
    unsubscribeUrl: 'https://dart.ng/email/unsubscribe?user=1&token=abc',
  });

  assert.match(content.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(content.html, /A &lt;script&gt; tag is not markup\./);
  assert.match(content.html, /href="https:\/\/dart\.ng\/email\/unsubscribe\?user=1&amp;token=abc"/);
  assert.match(content.text, /Unsubscribe: https:\/\/dart\.ng\/email\/unsubscribe/);
});
