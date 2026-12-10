function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createEmailContent({ name, heading, paragraphs, buttonText, buttonUrl, footer, unsubscribeUrl, brandLogoUrl }) {
  const safeName = escapeHtml(name || 'there');
  const safeHeading = escapeHtml(heading);
  const safeParagraphs = paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('');
  const logo = brandLogoUrl
    ? `<img src="${escapeHtml(brandLogoUrl)}" alt="DART.ng" width="118" style="display:block;width:118px;height:auto;margin:0 0 24px">`
    : '<strong style="display:block;margin:0 0 24px;color:#18181b;font-size:20px;letter-spacing:-.04em">DART.ng</strong>';
  const button = buttonText && buttonUrl
    ? `<p><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:#ffc82c;color:#18181b;padding:12px 18px;border-radius:8px;font-weight:700;text-decoration:none">${escapeHtml(buttonText)}</a></p>`
    : '';
  const safeFooter = footer ? `<p style="color:#71717a;font-size:13px">${escapeHtml(footer)}</p>` : '';
  const unsubscribe = unsubscribeUrl
    ? `<p style="color:#71717a;font-size:13px">You received this because you opted in to DART updates. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>`
    : '';

  return {
    html: `<div style="margin:0;background:#f7f7f4;padding:32px 16px;font-family:Arial,sans-serif;color:#18181b;line-height:1.65"><div style="max-width:560px;margin:0 auto;padding:32px 28px;background:#fff;border:1px solid #e8e8e2;border-radius:12px">${logo}<h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;letter-spacing:-.03em">${safeHeading}</h1><p>Hi ${safeName},</p>${safeParagraphs}${button}${safeFooter}${unsubscribe}</div></div>`,
    text: [`${heading}`, `Hi ${name || 'there'},`, ...paragraphs, buttonText && buttonUrl ? `${buttonText}: ${buttonUrl}` : '', footer || '', unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : ''].filter(Boolean).join('\n\n'),
  };
}

function createCustomEmailContent({ htmlBody, text, unsubscribeUrl }) {
  const unsubscribePlaceholder = '{{unsubscribeUrl}}';
  const usesUnsubscribePlaceholder = String(htmlBody).includes(unsubscribePlaceholder);
  let html = String(htmlBody);
  let textBody = String(text || '');
  if (unsubscribeUrl) {
    html = html.split(unsubscribePlaceholder).join(escapeHtml(unsubscribeUrl));
    textBody = textBody.split(unsubscribePlaceholder).join(unsubscribeUrl);
  } else {
    html = html.split(unsubscribePlaceholder).join('');
    textBody = textBody.split(unsubscribePlaceholder).join('');
  }

  if (unsubscribeUrl && !usesUnsubscribePlaceholder) {
    const unsubscribe = `<p style="margin:28px 0 0;padding-top:16px;border-top:1px solid #e8e8e2;color:#71717a;font:12px/1.5 Arial,sans-serif">You received this because you opted in to DART updates. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#565750">Unsubscribe</a></p>`;
    if (/<\/body\s*>/i.test(html)) html = html.replace(/<\/body\s*>/i, `${unsubscribe}</body>`);
    else if (/<\/html\s*>/i.test(html)) html = html.replace(/<\/html\s*>/i, `${unsubscribe}</html>`);
    else html += unsubscribe;
  }

  const plainUnsubscribe = unsubscribeUrl && !textBody.includes(unsubscribeUrl)
    ? `Unsubscribe: ${unsubscribeUrl}`
    : '';
  return {
    html,
    text: [textBody, plainUnsubscribe].filter(Boolean).join('\n\n'),
  };
}

async function sendResendEmail({ to, subject, html, text, eventKey }) {
  const apiKey = (process.env.RESEND_EMAIL_API_KEY || '').trim();
  const from = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (!apiKey || !from) {
    const error = new Error('Resend requires RESEND_EMAIL_API_KEY and RESEND_FROM_EMAIL.');
    error.code = 'RESEND_NOT_CONFIGURED';
    throw error;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': eventKey,
    },
    body: JSON.stringify({
      from,
      to,
      reply_to: (process.env.RESEND_REPLY_TO_EMAIL || 'contact@hello.dart.ng').trim(),
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.id !== 'string') {
    const error = new Error('Resend rejected the email request.');
    error.code = typeof result.name === 'string' ? result.name : 'RESEND_REQUEST_FAILED';
    error.status = response.status;
    error.providerMessage = typeof result.message === 'string' ? result.message : '';
    throw error;
  }
  return result.id;
}

module.exports = { createCustomEmailContent, createEmailContent, escapeHtml, sendResendEmail };
