function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createEmailContent({ name, heading, paragraphs, buttonText, buttonUrl, footer, unsubscribeUrl }) {
  const safeName = escapeHtml(name || 'there');
  const safeHeading = escapeHtml(heading);
  const safeParagraphs = paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('');
  const button = buttonText && buttonUrl
    ? `<p><a href="${escapeHtml(buttonUrl)}" style="display:inline-block;background:#ffc82c;color:#18181b;padding:12px 18px;border-radius:8px;font-weight:700;text-decoration:none">${escapeHtml(buttonText)}</a></p>`
    : '';
  const safeFooter = footer ? `<p style="color:#71717a;font-size:13px">${escapeHtml(footer)}</p>` : '';
  const unsubscribe = unsubscribeUrl
    ? `<p style="color:#71717a;font-size:13px">You received this because you opted in to DART updates. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>`
    : '';

  return {
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#18181b;line-height:1.6"><h1>${safeHeading}</h1><p>Hi ${safeName},</p>${safeParagraphs}${button}${safeFooter}${unsubscribe}</div>`,
    text: [`${heading}`, `Hi ${name || 'there'},`, ...paragraphs, buttonText && buttonUrl ? `${buttonText}: ${buttonUrl}` : '', footer || '', unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : ''].filter(Boolean).join('\n\n'),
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
      reply_to: (process.env.RESEND_REPLY_TO_EMAIL || 'getdartng@gmail.com').trim(),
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
    throw error;
  }
  return result.id;
}

module.exports = { createEmailContent, escapeHtml, sendResendEmail };
