const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const rateLimit = require('express-rate-limit').rateLimit;
const helmet = require('helmet');
const { AppDatabase } = require('./database');
const { hashPassword, verifyPassword } = require('./passwords');
const { createCustomEmailContent, createEmailContent, escapeHtml, sendResendEmail } = require('./email-service');
const { normalizeEmailTemplate, personalizeEmailTemplate } = require('./email-templates');
const {
  getReferralRewards,
  NAIRA_PER_POINT,
  REFEREE_SIGNUP_BONUS_POINTS,
  REFERRAL_POINTS_PER_SIGNUP,
} = require('./referral-rewards');
const { OAuth2Client } = require('google-auth-library');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const app = express();
const port = Number(process.env.PORT || 3000);
const legalVersion = '2026-12-08';
const isVercel = process.env.VERCEL === '1';
const isVercelPreview = isVercel && process.env.VERCEL_ENV === 'preview';
const isProduction = process.env.NODE_ENV === 'production' && !isVercelPreview;
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const vercelBaseUrl = isVercel && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '';
if (isProduction && !process.env.APP_BASE_URL) {
  throw new Error('APP_BASE_URL must be set to the public HTTPS URL in production.');
}
const appBaseUrl = (process.env.APP_BASE_URL || vercelBaseUrl || `http://localhost:${port}`).replace(/\/+$/, '');
const callbackUrl = process.env.GOOGLE_CALLBACK_URL || `${appBaseUrl}/auth/google/callback`;

const welcomeEmailHtml = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html dir="ltr" lang="en">
<head>
  <meta content="width=device-width" name="viewport"/>
  <meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/>
  <meta name="x-apple-disable-message-reformatting"/>
  <meta content="IE=edge" http-equiv="X-UA-Compatible"/>
  <meta content="telephone=no,address=no,email=no,date=no,url=no" name="format-detection"/>
  <style>
    @media only screen and (max-width: 600px) {
      .outer-padding { padding: 12px 8px !important; }
      .email-container { width: 100% !important; max-width: 100% !important; }
      .content-padding { padding-left: 22px !important; padding-right: 22px !important; }
      .intro-padding { padding-top: 28px !important; padding-bottom: 20px !important; }
      .welcome-label { font-size: 11px !important; }
      .main-heading { font-size: 26px !important; line-height: 1.25 !important; }
      .body-text, .highlight-text { font-size: 15px !important; line-height: 1.75 !important; }
      .highlight-heading { font-size: 21px !important; line-height: 1.35 !important; }
      .highlight-label { font-size: 11px !important; }
      .footer-padding { padding: 26px 18px !important; }
      .footer-description { font-size: 12px !important; line-height: 1.7 !important; }
      .social-links { font-size: 11px !important; line-height: 2.2 !important; }
      .footer-details { font-size: 10px !important; line-height: 1.8 !important; }
      .cta-link { font-size: 14px !important; padding: 14px 30px !important; }
    }
  </style>
</head>
<body dir="ltr" lang="en" style="background-color:#f5f5f5;margin:0;padding:0;width:100%">
<table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#f5f5f5">
  <tr>
    <td class="outer-padding" align="center" style="padding:20px 12px;background-color:#f5f5f5">
      <table class="email-container" align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background-color:#ffffff;color:#171717">
        <tr>
          <td>
            <img alt="DART logo featuring stylized white lettering and an open yellow box against a dark background with delivery-themed line art." src="https://resend-attachments.s3.amazonaws.com/6GEg3ThJtEVvE-JB_OJMHG/364f2452-598f-4d1e-a383-d38a2f9dbcbc" width="560" style="display:block;border:0;outline:none;text-decoration:none;width:100%;max-width:560px;height:auto;border-radius:12px 12px 0 0"/>
          </td>
        </tr>
        <tr>
          <td class="content-padding intro-padding" style="padding:36px 30px 24px">
            <p class="welcome-label" style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#777777">YOU&#x27;RE OFFICIALLY IN 🎉</p>
            <h1 class="main-heading" style="margin:0 0 18px;font-size:30px;line-height:1.3;font-weight:500;letter-spacing:-0.8px;color:#171717">Welcome to DART!</h1>
            <p class="body-text" style="margin:0 0 14px;font-size:16px;line-height:1.8;color:#666666">Hey {{firstName}},</p>
            <p class="body-text" style="margin:0 0 14px;font-size:16px;line-height:1.8;color:#666666">We&#x27;re glad you&#x27;re here! Welcome to DART, your new companion for making sending and receiving packages easier.</p>
            <p class="body-text" style="margin:0;font-size:16px;line-height:1.8;color:#666666">Whether you&#x27;re sending something across town or expecting a delivery, we&#x27;re here to make the journey simpler, smoother and more convenient.</p>
          </td>
        </tr>
        <tr>
          <td class="content-padding" style="padding:8px 30px 28px">
            <p class="highlight-label" style="margin:0 0 12px;padding:4px 4px 4px 8px;font-size:12px;line-height:1.5;width:80%;background-color:#FFD500;letter-spacing:1px;color:#171717;border-radius:4px">GOOD THINGS MOVE BETTER TOGETHER</p>
            <h2 class="highlight-heading" style="margin:0 0 12px;font-size:24px;line-height:1.35;font-weight:500;letter-spacing:-0.5px;color:#171717">Your next delivery starts here.</h2>
            <p class="highlight-text" style="margin:0;font-size:16px;line-height:1.8;color:#666666">Discover a simpler way to connect with delivery services and move your packages with ease.</p>
          </td>
        </tr>
        <tr>
          <td class="content-padding closing-padding" style="padding:0 30px 30px">
            <p class="body-text" style="margin:0 0 20px;font-size:16px;line-height:1.8;color:#666666">We&#x27;re excited to have you on board. Here&#x27;s to easier deliveries and better experiences!</p>
            <p class="body-text" style="margin:0;font-size:16px;line-height:1.8;color:#666666">Cheers,<br/>The DART Team</p>
          </td>
        </tr>
        <tr>
          <td class="content-padding" style="padding:0 30px 28px">
            <table width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="background:#fff8d8;border-radius:12px">
              <tr>
                <td style="padding:22px">
                  <p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:1px;color:#755800">YOUR WELCOME REWARD: {{signupBonusPoints}} PTS</p>
                  <h2 style="margin:0 0 10px;font-size:21px;line-height:1.35;font-weight:600;color:#171717">Share DART. Move up the queue.</h2>
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.7;color:#555555">Your balance is {{welcomePoints}} points, currently valued at an estimated ₦{{welcomeValueNaira}}. If you joined through a referral link, your 3-point signup bonus is included.</p>
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.7;color:#555555">Earn 2 points for each new person who joins through your link. Each point has an estimated value of ₦50, so one successful referral is worth an estimated ₦100.</p>
                  <p style="margin:0 0 12px;font-size:14px;line-height:1.7;overflow-wrap:anywhere"><a href="{{referralUrl}}" style="color:#171717;font-weight:bold">{{referralUrl}}</a></p>
                  <p style="margin:0;font-size:13px;line-height:1.7;color:#555555">Points are not cash or withdrawable before the DART app launches. After launch, withdrawals require downloading the app and completing and verifying your profile. You can also use eligible points toward an order.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td class="content-padding" align="center" style="padding:0 30px 38px">
            <a class="cta-link" href="{{referralUrl}}" rel="noopener noreferrer" style="display:inline-block;background:#FFD500;color:#171717;font-size:14px;line-height:1.2;padding:15px 32px;border-radius:50px;font-weight:500;text-decoration:none" target="_blank">Share your referral link &nbsp; →</a>
          </td>
        </tr>
        <tr>
          <td class="footer-padding" style="padding:30px 24px;background:#171717">
            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td align="center">
                  <img alt="DART" src="https://resend-attachments.s3.amazonaws.com/6GEg3ThJtEVvE-JB_OJMHG/d80a4afe-8096-4cb5-82b0-d7e96f1dc428" width="75" style="display:block;border:0;outline:none;text-decoration:none;height:auto;width:75px;margin:0 auto 14px"/>
                </td>
              </tr>
            </table>
            <p class="footer-description" style="margin:0 0 24px;font-size:13px;line-height:1.7;color:#aaaaaa;text-align:center">Making sending and receiving packages simpler,<br/>one delivery at a time.</p>
            <p class="social-links" style="margin:0 0 22px;font-size:12px;line-height:2.2;text-align:center">
              <a href="https://www.instagram.com/getdart.ng?utm_source=ig_web_button_share_sheet&amp;dmpr=ZDNlZDc0MzIxNw==" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">Instagram</a>&nbsp; · &nbsp;
              <a href="https://x.com/getdartng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">X</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">LinkedIn</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">Facebook</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">TikTok</a>
            </p>
            <table width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td style="border-top:1px solid #383838;padding-top:18px">
                  <p class="footer-details" style="margin:0 0 10px;font-size:11px;line-height:1.8;color:#888888;text-align:center">© 2027 DART.ng. All rights reserved.<br/>Good things move better together.<br/>Wuse 2, FCT, Abuja, Nigeria</p>
                  <p style="margin:0;font-size:11px;line-height:1.8;text-align:center"><a href="https://dart.ng" rel="noopener noreferrer" style="color:#FFD500;text-decoration:none" target="_blank">Visit DART</a>&nbsp; · &nbsp;<a href="mailto:support@dart.ng" rel="noopener noreferrer" style="color:#FFD500;text-decoration:none">Contact us</a></p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;

const passwordSecurityEmailHtml = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html dir="ltr" lang="en">
<head>
  <meta content="width=device-width" name="viewport"/>
  <meta content="text/html; charset=UTF-8" http-equiv="Content-Type"/>
  <meta name="x-apple-disable-message-reformatting"/>
  <meta content="IE=edge" http-equiv="X-UA-Compatible"/>
  <meta content="telephone=no,address=no,email=no,date=no,url=no" name="format-detection"/>
  <style>
    @media only screen and (max-width: 600px) {
      .outer-padding { padding: 12px 8px !important; }
      .email-container { width: 100% !important; max-width: 100% !important; }
      .content-padding { padding-left: 22px !important; padding-right: 22px !important; }
      .intro-padding { padding-top: 28px !important; padding-bottom: 20px !important; }
      .main-heading { font-size: 26px !important; line-height: 1.25 !important; }
      .body-text { font-size: 15px !important; line-height: 1.75 !important; }
      .highlight-label { font-size: 11px !important; }
      .highlight-heading { font-size: 21px !important; line-height: 1.35 !important; }
      .highlight-text { font-size: 15px !important; line-height: 1.75 !important; }
      .footer-padding { padding: 26px 18px !important; }
      .footer-description { font-size: 12px !important; line-height: 1.7 !important; }
      .social-links { font-size: 11px !important; line-height: 2.2 !important; }
      .footer-details { font-size: 10px !important; line-height: 1.8 !important; }
      .cta-link { font-size: 14px !important; padding: 14px 30px !important; }
    }
  </style>
</head>
<body dir="ltr" lang="en" style="background-color:#f5f5f5;margin:0;padding:0;width:100%">
<table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background-color:#f5f5f5">
  <tr>
    <td class="outer-padding" align="center" style="padding:20px 12px;background-color:#f5f5f5">
      <table class="email-container" align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background-color:#ffffff;color:#171717">
        <tr>
          <td>
            <img alt="DART logo featuring stylized white lettering and an open yellow box against a dark background with delivery-themed line art." src="https://resend-attachments.s3.amazonaws.com/6GEg3ThJtEVvE-JB_OJMHG/364f2452-598f-4d1e-a383-d38a2f9dbcbc" width="560" style="display:block;border:0;outline:none;text-decoration:none;width:100%;max-width:560px;height:auto;border-radius:12px 12px 0 0"/>
          </td>
        </tr>
        <tr>
          <td class="content-padding intro-padding" style="padding:36px 30px 24px">
            <p class="welcome-label" style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#777777">ACCOUNT SECURITY</p>
            <h1 class="main-heading" style="margin:0 0 18px;font-size:30px;line-height:1.3;font-weight:500;letter-spacing:-0.8px;color:#171717">{{passwordHeading}}</h1>
            <p class="body-text" style="margin:0 0 14px;font-size:16px;line-height:1.8;color:#666666">Hey {{firstName}},</p>
            <p class="body-text" style="margin:0 0 14px;font-size:16px;line-height:1.8;color:#666666">{{passwordMessage}}</p>
            <p class="body-text" style="margin:0;font-size:16px;line-height:1.8;color:#666666">If you did not make this change, secure your account immediately and contact our support team.</p>
          </td>
        </tr>
        <tr>
          <td class="content-padding" style="padding:8px 30px 28px">
            <p class="highlight-label" style="margin:0 0 12px;padding:4px 4px 4px 8px;font-size:12px;line-height:1.5;width:80%;background-color:#FFD500;letter-spacing:1px;color:#171717;border-radius:4px">GOOD THINGS MOVE BETTER TOGETHER</p>
            <h2 class="highlight-heading" style="margin:0 0 12px;font-size:24px;line-height:1.35;font-weight:500;letter-spacing:-0.5px;color:#171717">Your account is ready when you are.</h2>
            <p class="highlight-text" style="margin:0;font-size:16px;line-height:1.8;color:#666666">Open DART to continue setting up your account and stay up to date on easier deliveries.</p>
          </td>
        </tr>
        <tr>
          <td class="content-padding" align="center" style="padding:0 30px 38px">
            <a class="cta-link" href="https://dart.ng" rel="noopener noreferrer" style="display:inline-block;background:#FFD500;color:#171717;font-size:14px;line-height:1.2;padding:15px 32px;border-radius:50px;font-weight:500;text-decoration:none" target="_blank">Open DART &nbsp; →</a>
          </td>
        </tr>
        <tr>
          <td class="footer-padding" style="padding:30px 24px;background:#171717">
            <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td align="center">
                  <img alt="DART" src="https://resend-attachments.s3.amazonaws.com/6GEg3ThJtEVvE-JB_OJMHG/d80a4afe-8096-4cb5-82b0-d7e96f1dc428" width="75" style="display:block;border:0;outline:none;text-decoration:none;height:auto;width:75px;margin:0 auto 14px"/>
                </td>
              </tr>
            </table>
            <p class="footer-description" style="margin:0 0 24px;font-size:13px;line-height:1.7;color:#aaaaaa;text-align:center">Making sending and receiving packages simpler,<br/>one delivery at a time.</p>
            <p class="social-links" style="margin:0 0 22px;font-size:12px;line-height:2.2;text-align:center">
              <a href="https://www.instagram.com/getdart.ng?utm_source=ig_web_button_share_sheet&amp;dmpr=ZDNlZDc0MzIxNw==" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">Instagram</a>&nbsp; · &nbsp;
              <a href="https://x.com/getdartng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">X</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">LinkedIn</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">Facebook</a>&nbsp; · &nbsp;
              <a href="https://dart.ng" rel="noopener noreferrer" style="color:#ffffff;text-decoration:none" target="_blank">TikTok</a>
            </p>
            <table width="100%" border="0" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td style="border-top:1px solid #383838;padding-top:18px">
                  <p class="footer-details" style="margin:0 0 10px;font-size:11px;line-height:1.8;color:#888888;text-align:center">© 2027 DART.ng. All rights reserved.<br/>Good things move better together.<br/>Wuse 2, FCT, Abuja, Nigeria</p>
                  <p style="margin:0;font-size:11px;line-height:1.8;text-align:center"><a href="https://dart.ng" rel="noopener noreferrer" style="color:#FFD500;text-decoration:none" target="_blank">Visit DART</a>&nbsp; · &nbsp;<a href="mailto:support@dart.ng" rel="noopener noreferrer" style="color:#FFD500;text-decoration:none">Contact us</a></p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const googleEnabled = Boolean(clientId && clientSecret && callbackUrl);
const appUrl = new URL(appBaseUrl);
const secureCookie = appUrl.protocol === 'https:';
const sessionCookieName = 'dart_session';
const sessionLifetimeSeconds = 60 * 60 * 24 * 30;
const databaseUrl = (process.env.DATABASE_URL || '').trim();
const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(__dirname, 'data', 'dart.sqlite'));
const requiresPostgres = isProduction || (isVercel && process.env.VERCEL_ENV !== 'development');

if (requiresPostgres && !databaseUrl) {
  throw new Error('DATABASE_URL must point to the PostgreSQL database in production deployments.');
}

if (isProduction) {
  if (appUrl.protocol !== 'https:') {
    throw new Error('APP_BASE_URL must use HTTPS in production.');
  }
  if (!googleEnabled) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production.');
  }
  const callback = new URL(callbackUrl);
  if (callback.protocol !== 'https:' || callback.origin !== appUrl.origin || callback.pathname !== '/auth/google/callback') {
    throw new Error('GOOGLE_CALLBACK_URL must use the app HTTPS origin and /auth/google/callback path.');
  }
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}

if (process.env.TRUST_PROXY) {
  const trustProxyHops = Number(process.env.TRUST_PROXY);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 1) {
    throw new Error('TRUST_PROXY must be a positive number of trusted proxy hops.');
  }
  app.set('trust proxy', trustProxyHops);
}

const db = new AppDatabase({ databaseUrl, databasePath });
let databaseInitialization;

function ensureDatabase() {
  if (!databaseInitialization) {
    databaseInitialization = db.initialize().catch((error) => {
      databaseInitialization = null;
      throw error;
    });
  }
  return databaseInitialization;
}

const googleClient = googleEnabled
  ? new OAuth2Client(clientId, clientSecret, callbackUrl)
  : null;

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.tailwindcss.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'https://googleusercontent.com', 'https://*.googleusercontent.com', 'https://dart.ng'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null,
    },
  },
}));
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '2kb' }));
app.use(async (req, res, next) => {
  try {
    await ensureDatabase();
    next();
  } catch (error) {
    next(error);
  }
});
app.use('/assets', (req, res, next) => {
  if (req.path === '/logo.svg') res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, 'assets'), {
  dotfiles: 'deny',
  fallthrough: false,
  index: false,
  maxAge: '1d',
}));

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again later.' },
});

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function isValidEmailImage(contentType, data) {
  if (!Buffer.isBuffer(data)) return false;
  if (contentType === 'image/png') {
    return data.length >= 8 && data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  }
  if (contentType === 'image/jpeg') {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (contentType === 'image/gif') {
    const signature = data.toString('ascii', 0, 6);
    return signature === 'GIF87a' || signature === 'GIF89a';
  }
  return contentType === 'image/webp'
    && data.length >= 12
    && data.toString('ascii', 0, 4) === 'RIFF'
    && data.toString('ascii', 8, 12) === 'WEBP';
}

function getUnsubscribeUrl(user) {
  const token = createUnsubscribeToken(user);
  const url = new URL('/email/unsubscribe', appBaseUrl);
  url.searchParams.set('user', String(user.id));
  url.searchParams.set('token', token);
  return url.toString();
}

function createUnsubscribeToken(user) {
  const signingKey = (process.env.EMAIL_UNSUBSCRIBE_SECRET || '').trim();
  if (signingKey.length < 32) {
    const error = new Error('EMAIL_UNSUBSCRIBE_SECRET must contain at least 32 characters.');
    error.code = 'UNSUBSCRIBE_NOT_CONFIGURED';
    throw error;
  }
  const identity = `${user.id}:${String(user.email).trim().toLowerCase()}`;
  return crypto.createHmac('sha256', signingKey).update(identity).digest('hex');
}

async function sendTrackedEmail({ user, emailType, eventKey, subject, content, marketing = false }) {
  const now = new Date().toISOString();
  await db.run(`
    INSERT INTO email_events (event_key, email_type, user_id, status, created_at, updated_at)
    VALUES (?, ?, ?, 'pending', ?, ?)
    ON CONFLICT (event_key) DO NOTHING
  `, [eventKey, emailType, user.id, now, now]);

  const claim = await db.run(`
    UPDATE email_events
    SET status = 'sending', error_code = NULL, updated_at = ?
    WHERE event_key = ?
      AND (status IN ('pending', 'failed') OR (status = 'sending' AND updated_at < ?))
  `, [now, eventKey, new Date(Date.now() - 10 * 60 * 1000).toISOString()]);
  const claimed = db.isPostgres ? claim.rowCount : claim.changes;
  if (!claimed) return { sent: false, alreadyProcessed: true };

  try {
    const unsubscribeUrl = marketing ? getUnsubscribeUrl(user) : undefined;
    const formatted = content.htmlBody
      ? createCustomEmailContent({ ...content, unsubscribeUrl })
      : createEmailContent({
        ...content,
        name: user.name,
        brandLogoUrl: new URL('/assets/logo.svg', appBaseUrl).toString(),
        unsubscribeUrl,
      });
    const providerId = await sendResendEmail({
      to: user.email,
      subject,
      ...formatted,
      eventKey,
    });
    const sentAt = new Date().toISOString();
    await db.run(`
      UPDATE email_events
      SET status = 'sent', provider_id = ?, error_code = NULL, updated_at = ?, sent_at = ?
      WHERE event_key = ?
    `, [providerId, sentAt, sentAt, eventKey]);
    return { sent: true };
  } catch (error) {
    await db.run(`
      UPDATE email_events
      SET status = 'failed', error_code = ?, updated_at = ?
      WHERE event_key = ?
    `, [typeof error.code === 'string' ? error.code.slice(0, 100) : 'EMAIL_SEND_FAILED', new Date().toISOString(), eventKey]);
    console.error('Email delivery failed:', {
      emailType,
      eventKey,
      code: error.code || 'EMAIL_SEND_FAILED',
      status: error.status,
      providerMessage: error.providerMessage || error.message,
    });
    throw error;
  }
}

function getAdminEmailAllowlist() {
  return new Set((process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean));
}

function getSignupRedirect(error, returnTo = '/waitlist') {
  const query = new URLSearchParams({ oauthError: error });
  if (returnTo === '/admin') query.set('returnTo', '/admin');
  return `/signup.html?${query}`;
}

async function requireAdmin(req, res, next) {
  const user = await getSessionUser(req);
  if (!user) {
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Please sign in to continue.' });
    return res.redirect('/signup.html?returnTo=%2Fadmin');
  }
  const admins = getAdminEmailAllowlist();
  if (!admins.size) return res.status(503).send('Admin access is not configured.');
  if (!admins.has(user.email.toLowerCase())) {
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'You are not authorized to view this page.' });
    return res.redirect('/signup.html?returnTo=%2Fadmin&oauthError=notAdmin');
  }
  req.user = user;
  next();
}


const NICKNAME_ADJECTIVES = ['Reaper', 'Skipper', 'Archer', 'Gunner', 'Falcon', 'Viper', 'Shadow', 'Blaze', 'Cosmo', 'Titan', 'Ghost', 'Nova'];
function generateNickname(name, email, id) {
  const seed = (String(name || '') + String(email || '') + String(id || '')).split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const adj = NICKNAME_ADJECTIVES[seed % NICKNAME_ADJECTIVES.length];
  const num = (seed % 89) + 10;
  return `${adj}${num}`;
}

function getFirstName(value) {
  return typeof value === 'string' ? value.trim().split(/\s+/)[0] || '' : '';
}

function getCookie(req, name) {
  const cookies = (req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === name) {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    }
  }
  return null;
}

function setSessionCookie(res, token) {
  const secure = secureCookie ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${sessionCookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionLifetimeSeconds}${secure}`,
  );
}

function clearSessionCookie(res) {
  const secure = secureCookie ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${sessionCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

async function getSessionUser(req) {
  const token = getCookie(req, sessionCookieName);
  if (!token) return null;
  const session = await db.get(`
    SELECT users.id, users.name, users.email, users.queue_number,
           users.referral_code, users.referral_count, users.referred_by, users.created_at,
           users.google_picture_url,
           users.marketing_email_opt_in,
           CASE WHEN users.password_hash IS NOT NULL AND users.password_salt IS NOT NULL THEN TRUE ELSE FALSE END AS has_password
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `, [hash(token), Math.floor(Date.now() / 1000)]);
  return session || null;
}

async function requireAuth(req, res, next) {
  const user = await getSessionUser(req);
  if (!user) {
    if (req.path === '/waitlist' || req.path === '/waitlist.html') {
      return res.redirect('/signup.html');
    }
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  req.user = user;
  next();
}

function getGooglePictureUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))
    ) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

async function createOrFindUser({ googleSub, email, name, pictureUrl, referralCode, interest, allowCreate = true }) {
  if (!db.isPostgres) {
    const sqlite = db.sqlite;
    return db.sqliteTransaction(() => {
      const userByGoogle = sqlite.prepare('SELECT * FROM users WHERE google_sub = ?').get(googleSub);
      const userByEmail = sqlite.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);

      if (userByGoogle) {
        if (userByEmail && userByEmail.id !== userByGoogle.id) {
          throw new Error('That Google account email is already linked to another waitlist account.');
        }
        sqlite.prepare('UPDATE users SET email = ?, name = ?, google_picture_url = COALESCE(?, google_picture_url) WHERE id = ?')
          .run(email, name || userByGoogle.name, pictureUrl, userByGoogle.id);
        return { user: sqlite.prepare('SELECT * FROM users WHERE id = ?').get(userByGoogle.id), isNew: false, referrer: null };
      }

      if (userByEmail) {
        if (userByEmail.google_sub) {
          throw new Error('This email is already linked to a different Google account.');
        }
        sqlite.prepare('UPDATE users SET google_sub = ?, google_picture_url = COALESCE(?, google_picture_url) WHERE id = ?')
          .run(googleSub, pictureUrl, userByEmail.id);
        return { user: sqlite.prepare('SELECT * FROM users WHERE id = ?').get(userByEmail.id), isNew: false, referrer: null };
      }

      if (!allowCreate) return null;

      const referrer = referralCode
        ? sqlite.prepare('SELECT id FROM users WHERE referral_code = ? COLLATE NOCASE').get(referralCode)
        : null;
      const queueNumber = sqlite.prepare('SELECT COALESCE(MAX(queue_number), 0) + 1 AS next FROM users').get().next;
      let newReferralCode;
      do {
        newReferralCode = crypto.randomBytes(8).toString('hex').toUpperCase();
      } while (sqlite.prepare('SELECT 1 FROM users WHERE referral_code = ?').get(newReferralCode));

      const result = sqlite.prepare(`
        INSERT INTO users (name, email, interest, queue_number, referral_code, referred_by, google_sub, google_picture_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        name || email.split('@')[0],
        email,
        interest,
        queueNumber,
        newReferralCode,
        referrer ? referrer.id : null,
        googleSub,
        pictureUrl,
        new Date().toISOString(),
      );

      if (referrer) {
        sqlite.prepare('UPDATE users SET referral_count = referral_count + 1 WHERE id = ?').run(referrer.id);
      }
      const createdUser = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
        const updatedReferrer = referrer
          ? sqlite.prepare('SELECT id, name, email, referral_count, referred_by FROM users WHERE id = ?').get(referrer.id)
        : null;
      return { user: createdUser, isNew: true, referrer: updatedReferrer };
    });
  }

  return db.transaction(async (client) => {
    const userByGoogle = await db.get('SELECT * FROM users WHERE google_sub = ?', [googleSub], client);
    const userByEmail = await db.get('SELECT * FROM users WHERE lower(email) = lower(?)', [email], client);

    if (userByGoogle) {
      if (userByEmail && userByEmail.id !== userByGoogle.id) {
        throw new Error('That Google account email is already linked to another waitlist account.');
      }
      await db.run(
        'UPDATE users SET email = ?, name = ?, google_picture_url = COALESCE(?, google_picture_url) WHERE id = ?',
        [email, name || userByGoogle.name, pictureUrl, userByGoogle.id],
        client,
      );
      return { user: await db.get('SELECT * FROM users WHERE id = ?', [userByGoogle.id], client), isNew: false, referrer: null };
    }

    if (userByEmail) {
      if (userByEmail.google_sub) {
        throw new Error('This email is already linked to a different Google account.');
      }
      await db.run(
        'UPDATE users SET google_sub = ?, google_picture_url = COALESCE(?, google_picture_url) WHERE id = ?',
        [googleSub, pictureUrl, userByEmail.id],
        client,
      );
      return { user: await db.get('SELECT * FROM users WHERE id = ?', [userByEmail.id], client), isNew: false, referrer: null };
    }

    if (!allowCreate) return null;

    const referrer = referralCode
      ? await db.get('SELECT id FROM users WHERE lower(referral_code) = lower(?)', [referralCode], client)
      : null;
    const queueNumber = await db.nextQueueNumber(client);
    let newReferralCode;
    do {
      newReferralCode = crypto.randomBytes(8).toString('hex').toUpperCase();
    } while (await db.get('SELECT 1 FROM users WHERE referral_code = ?', [newReferralCode], client));

    const inserted = await db.get(`
      INSERT INTO users (name, email, interest, queue_number, referral_code, referred_by, google_sub, google_picture_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id
    `, [
      name || email.split('@')[0],
      email,
      interest,
      queueNumber,
      newReferralCode,
      referrer ? referrer.id : null,
      googleSub,
      pictureUrl,
      new Date().toISOString(),
    ], client);

    if (referrer) {
      await db.run('UPDATE users SET referral_count = referral_count + 1 WHERE id = ?', [referrer.id], client);
    }
    const createdUser = await db.get('SELECT * FROM users WHERE id = ?', [inserted.id], client);
    const updatedReferrer = referrer
      ? await db.get('SELECT id, name, email, referral_count, referred_by FROM users WHERE id = ?', [referrer.id], client)
      : null;
    return { user: createdUser, isNew: true, referrer: updatedReferrer };
  });
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Math.floor(Date.now() / 1000) + sessionLifetimeSeconds;
  await db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [
    hash(token),
    userId,
    expiresAt,
  ]);
  return token;
}

async function getPublicStats() {
  const totalResult = await db.get('SELECT COUNT(*) AS total FROM users');
  const avatars = await db.all(`
    SELECT google_picture_url AS "pictureUrl"
    FROM users
    WHERE google_picture_url IS NOT NULL
    ORDER BY id DESC
    LIMIT 5
  `);
  return { total: Number(totalResult.total), avatars: avatars.map((user) => user.pictureUrl) };
}

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/signup.html', (req, res) => res.sendFile(path.join(__dirname, 'signup.html')));
app.get('/about.html', (req, res) => res.sendFile(path.join(__dirname, 'about.html')));
app.get('/logistics.html', (req, res) => res.sendFile(path.join(__dirname, 'logistics.html')));
app.get('/terms', (req, res) => res.sendFile(path.join(__dirname, 'terms.html')));
app.get('/terms.html', (req, res) => res.sendFile(path.join(__dirname, 'terms.html')));
app.get('/privacy', (req, res) => res.sendFile(path.join(__dirname, 'privacy.html')));
app.get('/privacy.html', (req, res) => res.sendFile(path.join(__dirname, 'privacy.html')));
function sendWaitlistPage(req, res) {
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(__dirname, 'waitlist.html'));
}
app.get('/waitlist', requireAuth, sendWaitlistPage);
app.get('/waitlist.html', requireAuth, sendWaitlistPage);
app.get('/healthz', async (req, res) => {
  await db.get('SELECT 1');
  res.set('Cache-Control', 'no-store').json({ status: 'ok' });
});

app.get('/api/config', (req, res) => {
  res.json({ googleEnabled, legalVersion });
});

app.get('/api/stats', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getPublicStats());
});

app.get('/api/me', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const stats = await getPublicStats();
  const total = stats.total;
  const queuePositionResult = await db.get(`
    SELECT COUNT(*) AS count
    FROM users
    WHERE referral_count > ?
       OR (referral_count = ? AND queue_number < ?)
  `, [req.user.referral_count, req.user.referral_count, req.user.queue_number]);
  const queuePosition = Number(queuePositionResult.count) + 1;
  const referralRewards = getReferralRewards(req.user.referral_count, Boolean(req.user.referred_by));
  const leaders = await db.all(`
    SELECT id, name, referral_count AS "referralCount", google_picture_url AS "pictureUrl"
    FROM users
    WHERE referral_count > 0
    ORDER BY referral_count DESC, queue_number ASC
    LIMIT 4
  `);
  const formattedLeaders = leaders.map((leader) => ({
    id: leader.id,
    name: leader.id === req.user.id ? 'You' : getFirstName(leader.name),
    referralCount: leader.referralCount,
    pictureUrl: leader.pictureUrl,
    isSelf: leader.id === req.user.id,
  }));

  // Calculate current user's referral leaderboard rank
  let userReferralRank = null;
  if (req.user.referral_count > 0) {
    const higherRankUsers = await db.get(`
      SELECT COUNT(*) AS count
      FROM users
      WHERE referral_count > ?
         OR (referral_count = ? AND queue_number < ?)
    `, [req.user.referral_count, req.user.referral_count, req.user.queue_number]);
    userReferralRank = Number(higherRankUsers.count) + 1;
  }

  // Fetch all registered participants on the platform
  const participantRows = await db.all(`
    SELECT id, name, email,
      (SELECT COUNT(*) FROM users ahead
       WHERE ahead.referral_count > users.referral_count
          OR (ahead.referral_count = users.referral_count AND ahead.queue_number < users.queue_number)) + 1 AS "queueNumber",
      referral_count AS "referralCount", google_picture_url AS "pictureUrl"
    FROM users
    ORDER BY referral_count DESC, queue_number ASC
  `);
  const participants = participantRows.map((p) => ({
    id: p.id,
    name: p.name || 'Anonymous',
    nickname: generateNickname(p.name, p.email, p.id),
    queueNumber: p.queueNumber,
    referralCount: p.referralCount || 0,
    pictureUrl: p.pictureUrl,
    isSelf: p.id === req.user.id,
  }));

  res.json({
    name: getFirstName(req.user.name),
    fullName: req.user.name || '',
    nickname: generateNickname(req.user.name, req.user.email, req.user.id),
    email: req.user.email,
    queueNumber: queuePosition,
    total,
    avatars: stats.avatars,
    ahead: queuePosition - 1,
    referralCount: req.user.referral_count,
    points: referralRewards.points,
    rewardValueNaira: referralRewards.rewardValueNaira,
    pointsPerReferral: REFERRAL_POINTS_PER_SIGNUP,
    refereeSignupBonusPoints: REFEREE_SIGNUP_BONUS_POINTS,
    hasReferralBonus: referralRewards.signupBonusPoints > 0,
    nairaPerPoint: NAIRA_PER_POINT,
    referralRank: userReferralRank,
    marketingEmailOptIn: Boolean(req.user.marketing_email_opt_in),
    pictureUrl: req.user.google_picture_url,
    hasPassword: Boolean(req.user.has_password),
    leaders: formattedLeaders,
    participants,
    referralUrl: `${appBaseUrl}/signup.html?ref=${encodeURIComponent(req.user.referral_code)}`,
    registeredAt: req.user.created_at,
  });
});

app.post('/api/preferences', requireAuth, async (req, res) => {
  const optedIn = req.body && req.body.marketingEmailOptIn === true;
  const now = new Date().toISOString();
  await db.run(`
    UPDATE users
    SET marketing_email_opt_in = ?,
        marketing_email_opt_in_at = CASE WHEN ? THEN ? ELSE marketing_email_opt_in_at END,
        marketing_email_opt_out_at = CASE WHEN ? THEN NULL ELSE ? END
    WHERE id = ?
  `, [optedIn, optedIn, now, optedIn, now, req.user.id]);
  res.json({ marketingEmailOptIn: optedIn });
});

app.get('/email/unsubscribe', async (req, res) => {
  const userId = Number(req.query.user);
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  if (!Number.isSafeInteger(userId) || userId < 1 || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).send('This unsubscribe link is invalid or expired.');
  }
  const user = await db.get('SELECT id, email FROM users WHERE id = ?', [userId]);
  if (!user || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(createUnsubscribeToken(user)))) {
    return res.status(400).send('This unsubscribe link is invalid or expired.');
  }
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Email preferences | DART.ng</title>
    <body style="font:16px Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#18181b">
      <h1>Unsubscribe from DART updates?</h1>
      <p>You will stop receiving optional product news, launch announcements, and offers. Essential account messages may still be sent.</p>
      <form method="post" action="/email/unsubscribe">
        <input type="hidden" name="user" value="${userId}">
        <input type="hidden" name="token" value="${token}">
        <button style="background:#ffc82c;border:0;border-radius:8px;padding:12px 18px;font-weight:bold;cursor:pointer">Unsubscribe</button>
      </form>
    </body></html>`);
});

app.post('/email/unsubscribe', async (req, res) => {
  const userId = Number(req.body && req.body.user);
  const token = typeof (req.body && req.body.token) === 'string' ? req.body.token : '';
  if (!Number.isSafeInteger(userId) || userId < 1 || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).send('This unsubscribe link is invalid or expired.');
  }
  const user = await db.get('SELECT id, email FROM users WHERE id = ?', [userId]);
  if (!user || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(createUnsubscribeToken(user)))) {
    return res.status(400).send('This unsubscribe link is invalid or expired.');
  }
  await db.run(
    'UPDATE users SET marketing_email_opt_in = FALSE, marketing_email_opt_out_at = ? WHERE id = ?',
    [new Date().toISOString(), userId],
  );
  res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Unsubscribed | DART.ng</title>
    <body style="font:16px Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#18181b">
      <h1>You're unsubscribed</h1><p>You will no longer receive optional DART updates at this email address.</p>
      <a href="/">Return to DART.ng</a>
    </body></html>`);
});

app.get(['/admin', '/admin.html'], requireAdmin, (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/api/admin/summary', requireAdmin, async (req, res) => {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const summary = await db.get(`
    SELECT COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN lower(interest) = 'rider' THEN 1 ELSE 0 END), 0) AS rider_count,
      COALESCE(SUM(CASE WHEN lower(interest) IN ('sender', 'receiver', 'all') THEN 1 ELSE 0 END), 0) AS customer_count,
      COALESCE(SUM(CASE WHEN lower(interest) NOT IN ('sender', 'receiver', 'rider', 'all') THEN 1 ELSE 0 END), 0) AS other_interest_count,
      COALESCE(SUM(CASE WHEN marketing_email_opt_in = TRUE THEN 1 ELSE 0 END), 0) AS opted_in_count,
      COALESCE(SUM(CASE WHEN referred_by IS NOT NULL THEN 1 ELSE 0 END), 0) AS referred_signup_count,
      COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS last_seven_days
    FROM users
  `, [sevenDaysAgo]);
  const growth = await db.all(`
    SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS registrations
    FROM users
    WHERE created_at >= ?
    GROUP BY substr(created_at, 1, 10)
    ORDER BY day
  `, [sevenDaysAgo]);
  const launch = await db.get(`
    SELECT
      COALESCE(SUM(CASE WHEN launch_status = 'waitlisted' THEN 1 ELSE 0 END), 0) AS waitlisted,
      COALESCE(SUM(CASE WHEN launch_status = 'invited' THEN 1 ELSE 0 END), 0) AS invited
    FROM users
  `);
  res.set('Cache-Control', 'no-store').json({
    total: Number(summary.total),
    riderCount: Number(summary.rider_count),
    customerCount: Number(summary.customer_count),
    otherInterestCount: Number(summary.other_interest_count),
    optedInCount: Number(summary.opted_in_count),
    referredSignupCount: Number(summary.referred_signup_count),
    lastSevenDays: Number(summary.last_seven_days),
    launchWaitlisted: Number(launch.waitlisted),
    launchInvited: Number(launch.invited),
    growth: growth.map((row) => ({ day: row.day, registrations: Number(row.registrations) })),
  });
});

function getAdminUserFilters(query) {
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  const interest = typeof query.interest === 'string' ? query.interest.trim().slice(0, 40) : '';
  const launchStatus = typeof query.launchStatus === 'string' ? query.launchStatus : '';
  const conditions = [];
  const parameters = [];
  if (search) {
    conditions.push('(lower(name) LIKE lower(?) OR lower(email) LIKE lower(?) OR lower(referral_code) LIKE lower(?))');
    const pattern = `%${search}%`;
    parameters.push(pattern, pattern, pattern);
  }
  if (interest) {
    conditions.push('lower(interest) = lower(?)');
    parameters.push(interest);
  }
  if (launchStatus === 'waitlisted' || launchStatus === 'invited') {
    conditions.push('launch_status = ?');
    parameters.push(launchStatus);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', parameters };
}

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  const { where, parameters } = getAdminUserFilters(req.query);
  const limitValue = Number(req.query.limit);
  const offsetValue = Number(req.query.offset);
  const limit = Number.isInteger(limitValue) ? Math.min(Math.max(limitValue, 1), 100) : 50;
  const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;
  const users = await db.all(`
    SELECT id, name, email, interest, queue_number AS "queueNumber",
      referral_count AS "referralCount", launch_status AS "launchStatus",
      marketing_email_opt_in AS "marketingEmailOptIn", created_at AS "createdAt"
    FROM users ${where}
    ORDER BY queue_number ASC
    LIMIT ? OFFSET ?
  `, [...parameters, limit, offset]);
  const count = await db.get(`SELECT COUNT(*) AS total FROM users ${where}`, parameters);
  res.set('Cache-Control', 'no-store').json({
    users: users.map((user) => ({ ...user, marketingEmailOptIn: Boolean(user.marketingEmailOptIn) })),
    total: Number(count.total),
    limit,
    offset,
  });
});

function csvCell(value) {
  let text = String(value == null ? '' : value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

app.get('/api/admin/export.csv', requireAdmin, async (req, res) => {
  const { where, parameters } = getAdminUserFilters(req.query);
  const users = await db.all(`
    SELECT id, name, email, interest, queue_number, referral_count, launch_status,
      marketing_email_opt_in, created_at
    FROM users ${where}
    ORDER BY queue_number ASC
    LIMIT 5000
  `, parameters);
  const headers = ['id', 'name', 'email', 'interest', 'queue_number', 'referral_count', 'launch_status', 'marketing_email_opt_in', 'created_at'];
  const csv = [headers, ...users.map((user) => headers.map((header) => user[header]))]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
  res.set({
    'Cache-Control': 'private, no-store',
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="dart-registrations.csv"',
  }).send(csv);
});

app.get('/api/admin/email-diagnostics', requireAdmin, async (req, res) => {
  const apiKeyConfigured = Boolean((process.env.RESEND_EMAIL_API_KEY || '').trim());
  const fromConfigured = Boolean((process.env.RESEND_FROM_EMAIL || '').trim());
  const events = await db.all(`
    SELECT event_key AS "eventKey", email_type AS "emailType", user_id AS "userId",
      status, error_code AS "errorCode", provider_id AS "providerId",
      created_at AS "createdAt", sent_at AS "sentAt", updated_at AS "updatedAt"
    FROM email_events
    ORDER BY updated_at DESC
    LIMIT 100
  `);
  res.set('Cache-Control', 'private, no-store').json({
    resendConfigured: apiKeyConfigured && fromConfigured,
    apiKeyConfigured,
    fromConfigured,
    fromAddress: (process.env.RESEND_FROM_EMAIL || '').trim() || null,
    replyToAddress: (process.env.RESEND_REPLY_TO_EMAIL || 'contact@hello.dart.ng').trim(),
    events,
  });
});

app.post('/api/admin/email-test', requireAdmin, async (req, res) => {
  try {
    const providerId = await sendResendEmail({
      to: req.user.email,
      subject: 'DART email delivery test',
      html: '<div style="font-family:Arial,sans-serif"><h1>DART email delivery test</h1><p>If you received this email, Resend is working.</p></div>',
      text: 'DART email delivery test\n\nIf you received this email, Resend is working.',
      eventKey: `email-test:${req.user.id}:${crypto.randomUUID()}`,
    });
    res.json({ sent: true, providerId });
  } catch (error) {
    res.status(502).json({
      sent: false,
      code: error.code || 'EMAIL_SEND_FAILED',
      status: error.status || null,
      message: error.providerMessage || error.message,
    });
  }
});

app.get('/api/admin/email-templates', requireAdmin, async (req, res) => {
  const templates = await db.all(`
    SELECT id, name, subject, heading, message, html_body AS "htmlBody",
      button_text AS "buttonText", button_url AS "buttonUrl",
      footer, created_at AS "createdAt", updated_at AS "updatedAt"
    FROM email_templates
    ORDER BY updated_at DESC, id DESC
  `);
  res.set('Cache-Control', 'no-store').json({ templates: templates.map((template) => ({ ...template, id: Number(template.id) })) });
});

app.post('/api/admin/email-templates', requireAdmin, async (req, res) => {
  let template;
  try {
    template = normalizeEmailTemplate(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const now = new Date().toISOString();
  const result = await db.get(`
    INSERT INTO email_templates (name, subject, heading, message, html_body, button_text, button_url, footer, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `, [template.name, template.subject, template.heading, template.message, template.htmlBody, template.buttonText, template.buttonUrl, template.footer, now, now]);
  res.status(201).json({ id: Number(result.id) });
});

app.put('/api/admin/email-templates/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid email template.' });
  let template;
  try {
    template = normalizeEmailTemplate(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const result = await db.run(`
    UPDATE email_templates
    SET name = ?, subject = ?, heading = ?, message = ?, html_body = ?, button_text = ?, button_url = ?, footer = ?, updated_at = ?
    WHERE id = ?
  `, [template.name, template.subject, template.heading, template.message, template.htmlBody, template.buttonText, template.buttonUrl, template.footer, new Date().toISOString(), id]);
  const updated = db.isPostgres ? result.rowCount : result.changes;
  if (!updated) return res.status(404).json({ error: 'Email template not found.' });
  res.json({ id });
});

app.delete('/api/admin/email-templates/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid email template.' });
  const result = await db.run('DELETE FROM email_templates WHERE id = ?', [id]);
  const deleted = db.isPostgres ? result.rowCount : result.changes;
  if (!deleted) return res.status(404).json({ error: 'Email template not found.' });
  res.status(204).end();
});

app.post('/api/admin/email-template-images', requireAdmin, express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
  const contentType = String(req.get('Content-Type') || '').split(';', 1)[0].trim().toLowerCase();
  if (!isValidEmailImage(contentType, req.body)) {
    return res.status(415).json({ error: 'Upload a valid PNG, JPEG, GIF, or WebP image.' });
  }
  const id = crypto.randomBytes(24).toString('base64url');
  await db.run(
    'INSERT INTO email_template_images (id, content_type, image_data, created_at) VALUES (?, ?, ?, ?)',
    [id, contentType, req.body, new Date().toISOString()],
  );
  res.status(201).json({ url: new URL(`/email-assets/${id}`, appBaseUrl).toString() });
});

app.get('/email-assets/:id', async (req, res) => {
  if (!/^[A-Za-z0-9_-]{32}$/.test(req.params.id)) return res.status(404).end();
  const image = await db.get('SELECT content_type, image_data FROM email_template_images WHERE id = ?', [req.params.id]);
  if (!image || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(image.content_type)) {
    return res.status(404).end();
  }
  res.set({
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Type': image.content_type,
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'X-Content-Type-Options': 'nosniff',
  }).send(image.image_data);
});

app.post('/api/admin/invitations', requireAdmin, async (req, res) => {
  const requestedIds = req.body && req.body.userIds;
  if (!Array.isArray(requestedIds) || requestedIds.length < 1 || requestedIds.length > 50
    || requestedIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    return res.status(400).json({ error: 'Select between 1 and 50 valid users.' });
  }
  const userIds = [...new Set(requestedIds)];
  const placeholders = userIds.map(() => '?').join(', ');
  const users = await db.all(`
    SELECT id, name, email, referral_count AS "referralCount",
      (referred_by IS NOT NULL) AS "usedReferralLink", marketing_email_opt_in, launch_status
    FROM users WHERE id IN (${placeholders})
  `, userIds);
  let sent = 0;
  let skipped = userIds.length - users.length;
  let failed = 0;
  for (const user of users) {
    if (!user.marketing_email_opt_in) {
      skipped += 1;
      continue;
    }
    const currentConsent = await db.get('SELECT marketing_email_opt_in FROM users WHERE id = ?', [user.id]);
    if (!currentConsent || !currentConsent.marketing_email_opt_in) {
      skipped += 1;
      continue;
    }
    try {
      const referralRewards = getReferralRewards(user.referralCount, Boolean(user.usedReferralLink));
      const result = await sendTrackedEmail({
        user,
        emailType: 'launch_invitation',
        eventKey: `launch-invitation:${user.id}`,
        subject: 'Your DART launch invitation is here',
        marketing: true,
        content: {
          heading: 'Your DART launch invitation is here',
          paragraphs: [
            'You are invited to be among the first to try DART. We will share the next steps as launch access opens.',
            `Your referral balance is ${referralRewards.points} points, currently valued at an estimated ₦${referralRewards.rewardValueNaira.toLocaleString('en-NG')}. Each successful referral earns 2 points, valued at ₦50 per point.`,
            referralRewards.signupBonusPoints
              ? 'Your balance includes the 3-point welcome bonus for joining through a referral link.'
              : "You can earn a 3-point welcome bonus by joining through someone else's referral link.",
            'When the DART app is available on Google Play and the App Store, eligible points can be used through DART Wallet for a withdrawal or toward an order. Withdrawals require downloading the app and completing and verifying your profile.',
          ],
          buttonText: 'Visit DART.ng',
          buttonUrl: appBaseUrl,
        },
      });
      await db.run(
        "UPDATE users SET launch_status = 'invited', launch_invited_at = COALESCE(launch_invited_at, ?) WHERE id = ?",
        [new Date().toISOString(), user.id],
      );
      if (result.sent) sent += 1;
      else skipped += 1;
    } catch (error) {
      failed += 1;
      console.error('Launch invitation email delivery failed:', error.code || 'EMAIL_SEND_FAILED');
    }
  }
  res.json({ sent, skipped, failed });
});

app.post('/api/admin/announcements', requireAdmin, async (req, res) => {
  const templateId = Number(req.body && req.body.templateId);
  const campaignName = typeof (req.body && req.body.name) === 'string' ? req.body.name.trim() : '';
  if (!Number.isSafeInteger(templateId) || templateId < 1 || !campaignName || campaignName.length > 100) {
    return res.status(400).json({ error: 'Choose a saved template and enter a campaign name (up to 100 characters).' });
  }
  const template = await db.get(`
    SELECT id, subject, heading, message, html_body AS "htmlBody", button_text AS "buttonText",
      button_url AS "buttonUrl", footer
    FROM email_templates WHERE id = ?
  `, [templateId]);
  if (!template) return res.status(404).json({ error: 'Email template not found.' });
  const announcement = await db.get(`
    INSERT INTO announcements (campaign_name, template_id, subject, heading, message, html_body, button_text, button_url, footer, sent_count, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    RETURNING id
  `, [campaignName, template.id, template.subject, template.heading, template.message, template.htmlBody, template.buttonText, template.buttonUrl, template.footer, new Date().toISOString()]);
  res.status(201).json({ id: Number(announcement.id) });
});

app.get('/api/admin/announcements', requireAdmin, async (req, res) => {
  const announcements = await db.all(`
    SELECT a.id, COALESCE(a.campaign_name, a.subject) AS name, a.subject,
      a.sent_count AS "sentCount", a.created_at AS "createdAt",
      (SELECT COUNT(*) FROM users u
        WHERE u.marketing_email_opt_in = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM email_events e
            WHERE e.event_key = 'announcement:' || CAST(a.id AS TEXT) || ':user:' || CAST(u.id AS TEXT)
              AND e.status = 'sent'
          )
      ) AS remaining
    FROM announcements a
    ORDER BY a.id DESC
    LIMIT 20
  `);
  res.set('Cache-Control', 'no-store').json({
    announcements: announcements.map((item) => ({
      ...item,
      id: Number(item.id),
      sentCount: Number(item.sentCount),
      remaining: Number(item.remaining),
    })),
  });
});

app.post('/api/admin/announcements/:id/send-next', requireAdmin, async (req, res) => {
  const announcementId = Number(req.params.id);
  if (!Number.isSafeInteger(announcementId) || announcementId < 1) {
    return res.status(400).json({ error: 'Invalid announcement.' });
  }
  const announcement = await db.get(`
    SELECT id, subject, COALESCE(heading, subject) AS heading, message, html_body AS "htmlBody",
      button_text AS "buttonText", button_url AS "buttonUrl", footer
    FROM announcements WHERE id = ?
  `, [announcementId]);
  if (!announcement) return res.status(404).json({ error: 'Announcement not found.' });
  const eventPrefix = `announcement:${announcementId}:user:`;
  const recipients = await db.all(`
    SELECT u.id, u.name, u.email, u.referral_count AS "referralCount",
      (u.referred_by IS NOT NULL) AS "usedReferralLink",
      (SELECT COUNT(*) FROM users ahead
       WHERE ahead.referral_count > u.referral_count
          OR (ahead.referral_count = u.referral_count AND ahead.queue_number < u.queue_number)) + 1 AS "queueNumber",
      u.referral_code AS "referralCode"
    FROM users u
    WHERE u.marketing_email_opt_in = TRUE
      AND NOT EXISTS (
        SELECT 1 FROM email_events e
        WHERE e.event_key = ? || CAST(u.id AS TEXT) AND e.status = 'sent'
      )
    ORDER BY u.id ASC
    LIMIT 10
  `, [eventPrefix]);
  let sent = 0;
  let failed = 0;
  for (const recipient of recipients) {
    const currentConsent = await db.get('SELECT marketing_email_opt_in FROM users WHERE id = ?', [recipient.id]);
    if (!currentConsent || !currentConsent.marketing_email_opt_in) continue;
    try {
      const content = personalizeEmailTemplate(announcement, {
        ...recipient,
        referralUrl: `${appBaseUrl}/signup.html?ref=${encodeURIComponent(recipient.referralCode)}`,
      });
      const result = await sendTrackedEmail({
        user: recipient,
        emailType: 'announcement',
        eventKey: `${eventPrefix}${recipient.id}`,
        subject: content.subject,
        marketing: true,
        content,
      });
      if (result.sent) sent += 1;
    } catch (error) {
      failed += 1;
      console.error('Announcement email delivery failed:', error.code || 'EMAIL_SEND_FAILED');
    }
  }
  if (sent) {
    await db.run('UPDATE announcements SET sent_count = sent_count + ? WHERE id = ?', [sent, announcementId]);
  }
  const remaining = await db.get(`
    SELECT COUNT(*) AS total
    FROM users u
    WHERE u.marketing_email_opt_in = TRUE
      AND NOT EXISTS (
        SELECT 1 FROM email_events e
        WHERE e.event_key = ? || CAST(u.id AS TEXT) AND e.status = 'sent'
      )
  `, [eventPrefix]);
  res.json({ sent, failed, remaining: Number(remaining.total) });
});

app.post('/api/login', authRateLimit, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || email.length > 254 || !password || password.length > 128) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }

  const user = await db.get(
    'SELECT id, password_hash, password_salt FROM users WHERE lower(email) = lower(?)',
    [email],
  );
  if (!user || !await verifyPassword(password, user.password_salt, user.password_hash)) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }

  const sessionToken = await createSession(user.id);
  setSessionCookie(res, sessionToken);
  res.json({ signedIn: true });
});

app.post('/api/password', authRateLimit, requireAuth, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
  }

  const passwordWasSet = Boolean(req.user.has_password);
  const passwordHeading = passwordWasSet ? 'Your password was changed' : 'Your password was created';
  const passwordMessage = passwordWasSet
    ? 'A new password was set for your DART account.'
    : 'Your DART account now has a password you can use to sign in.';
  const firstName = String(req.user.name || '').trim().split(/\s+/)[0] || 'there';
  const passwordDetails = await hashPassword(password);
  await db.run(
    'UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?',
    [passwordDetails.hash, passwordDetails.salt, req.user.id],
  );
  try {
    await sendTrackedEmail({
      user: req.user,
      emailType: 'password_security',
      eventKey: `password-security:${req.user.id}:${crypto.randomUUID()}`,
      subject: passwordWasSet ? 'Your DART password was changed' : 'Your DART password was created',
      content: {
        heading: passwordHeading,
        paragraphs: [
          `Hey ${firstName},`,
          passwordMessage,
          'If you did not make this change, secure your account immediately and contact our support team.',
        ],
        buttonText: 'Open DART',
        buttonUrl: appBaseUrl,
        htmlBody: passwordSecurityEmailHtml
          .replace('{{passwordHeading}}', escapeHtml(passwordHeading))
          .replace('{{passwordMessage}}', escapeHtml(passwordMessage))
          .replace('{{firstName}}', escapeHtml(firstName)),
      },
    });
  } catch (error) {
    console.error('Password security email delivery failed:', error.code || 'EMAIL_SEND_FAILED');
  }
  res.json({ passwordSet: true });
});

app.post('/api/logout', requireAuth, async (req, res) => {
  const token = getCookie(req, sessionCookieName);
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [hash(token)]);
  clearSessionCookie(res);
  res.json({ signedOut: true });
});

app.get('/auth/google', authRateLimit, async (req, res) => {
  const returnTo = req.query.returnTo === '/admin' ? '/admin' : '/waitlist';
  const intent = req.query.intent === 'signin' ? 'signin' : 'signup';
  if (!googleClient) {
    return res.status(503).send('Google sign-in is not configured on this server.');
  }
  const allowedInterests = new Set(['sender', 'receiver', 'rider', 'all']);
  const interest = typeof req.query.interest === 'string' ? req.query.interest : '';
  if (intent === 'signup') {
    if (req.query.legalVersion !== legalVersion) {
      return res.redirect(getSignupRedirect('legal', returnTo));
    }
    if (!allowedInterests.has(interest)) {
      return res.redirect(getSignupRedirect('interest', returnTo));
    }
  }

  const rawReferralCode = intent === 'signup' && typeof req.query.ref === 'string' ? req.query.ref.trim() : '';
  if (rawReferralCode.length > 64) {
    return res.status(400).send('Invalid referral link.');
  }
  const referrer = rawReferralCode
    ? await db.get('SELECT referral_code FROM users WHERE lower(referral_code) = lower(?)', [rawReferralCode])
    : null;
  if (rawReferralCode && !referrer) {
    return res.status(400).send('This referral link is not valid.');
  }

  const now = Math.floor(Date.now() / 1000);
  const legalAcceptedAt = intent === 'signup' ? new Date(now * 1000).toISOString() : null;
  const marketingOptIn = intent === 'signup' && req.query.marketingOptIn === '1';
  const marketingOptInValue = db.isPostgres ? marketingOptIn : Number(marketingOptIn);
  await db.run('DELETE FROM oauth_states WHERE expires_at <= ?', [now]);
  const state = crypto.randomBytes(32).toString('base64url');
  await db.run('INSERT INTO oauth_states (state_hash, referral_code, expires_at, legal_accepted_at, legal_version, marketing_email_opt_in, interest, return_to, intent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    hash(state),
    referrer ? referrer.referral_code : null,
    now + 10 * 60,
    legalAcceptedAt,
    intent === 'signup' ? legalVersion : null,
    marketingOptInValue,
    intent === 'signup' ? interest : 'unspecified',
    returnTo,
    intent,
  ]);
  const authorizationUrl = googleClient.generateAuthUrl({
    access_type: 'online',
    prompt: 'select_account',
    scope: ['openid', 'email', 'profile'],
    state,
  });
  res.redirect(authorizationUrl);
});

app.get('/auth/google/callback', authRateLimit, async (req, res) => {
  if (!googleClient || typeof req.query.state !== 'string') {
    return res.redirect('/signup.html?oauthError=failed');
  }

  const stateHash = hash(req.query.state);
  const now = Math.floor(Date.now() / 1000);
  const stateRow = await db.get('SELECT referral_code, expires_at, legal_accepted_at, legal_version, marketing_email_opt_in, interest, return_to, intent FROM oauth_states WHERE state_hash = ?', [stateHash]);
  await db.run('DELETE FROM oauth_states WHERE state_hash = ?', [stateHash]);
  if (!stateRow || stateRow.expires_at <= now) {
    return res.redirect('/signup.html?oauthError=failed');
  }
  if (stateRow.intent !== 'signin' && (!stateRow.legal_accepted_at || stateRow.legal_version !== legalVersion)) {
    return res.redirect(getSignupRedirect('legal', stateRow.return_to));
  }
  if (req.query.error) {
    return res.redirect(getSignupRedirect('cancelled', stateRow.return_to));
  }
  if (typeof req.query.code !== 'string') {
    return res.redirect(getSignupRedirect('failed', stateRow.return_to));
  }

  try {
    const { tokens } = await googleClient.getToken({
      code: req.query.code,
      redirect_uri: callbackUrl,
    });
    if (!tokens.id_token) {
      throw new Error('Google did not return an ID token.');
    }
    const ticket = await googleClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: clientId,
    });
    const profile = ticket.getPayload();
    if (!profile || !profile.sub || !profile.email || profile.email_verified !== true) {
      throw new Error('Google account email is not verified.');
    }

    const registration = await createOrFindUser({
      googleSub: profile.sub,
      email: profile.email.trim().toLowerCase(),
      name: typeof profile.name === 'string' ? profile.name.trim().slice(0, 200) : '',
      pictureUrl: getGooglePictureUrl(profile.picture),
      referralCode: stateRow.referral_code,
      interest: stateRow.interest,
      allowCreate: stateRow.intent !== 'signin',
    });
    if (!registration) {
      return res.redirect(getSignupRedirect('accountNotFound', stateRow.return_to));
    }
    const user = registration.user;
    if (stateRow.intent !== 'signin') {
      const marketingOptIn = Boolean(stateRow.marketing_email_opt_in);
      const consentUpdatedAt = new Date().toISOString();
      await db.run(`UPDATE users
        SET legal_accepted_at = ?, legal_version = ?,
            marketing_email_opt_in = CASE WHEN ? THEN TRUE ELSE marketing_email_opt_in END,
            marketing_email_opt_in_at = CASE WHEN ? THEN ? ELSE marketing_email_opt_in_at END,
            marketing_email_opt_out_at = CASE WHEN ? THEN NULL ELSE marketing_email_opt_out_at END
        WHERE id = ?`, [
        stateRow.legal_accepted_at,
        stateRow.legal_version,
        marketingOptIn,
        marketingOptIn,
        consentUpdatedAt,
        marketingOptIn,
        user.id,
      ]);
    }
    if (registration.isNew) {
      try {
        const firstName = String(user.name || '').trim().split(/\s+/)[0] || 'there';
        const referralUrl = `${appBaseUrl}/signup.html?ref=${encodeURIComponent(user.referral_code)}`;
        const welcomeRewards = getReferralRewards(user.referral_count, Boolean(user.referred_by));
        const welcomeParagraphs = [
          `Hey ${firstName},`,
          "We're glad you're here! DART makes sending and receiving packages simpler.",
          'Share your referral link to earn 2 points for each successful new signup. Each point has an estimated value of ₦50, or ₦100 per successful referral.',
          `Your referral link: ${referralUrl}`,
          `Your signup reward: ${welcomeRewards.signupBonusPoints} points${welcomeRewards.signupBonusPoints ? ', valued at an estimated ₦150' : ' (you joined without a referral link)'}. Your total balance is ${welcomeRewards.points} points, currently valued at an estimated ₦${welcomeRewards.rewardValueNaira.toLocaleString('en-NG')}.`,
          'Points are an estimated reward, not cash, and cannot be withdrawn before the DART app launches. After launch, withdrawals require downloading the app and completing and verifying your profile; eligible points can also be used toward an order.',
        ];
        await sendTrackedEmail({
          user,
          emailType: 'welcome',
          eventKey: `welcome:${user.id}`,
          subject: 'Welcome to DART — earn 2 points for each referral',
          content: {
            heading: 'Welcome to DART!',
            paragraphs: welcomeParagraphs,
            text: welcomeParagraphs.join('\n\n'),
            htmlBody: welcomeEmailHtml
              .replace('{{firstName}}', escapeHtml(firstName))
              .replace('{{signupBonusPoints}}', String(welcomeRewards.signupBonusPoints))
              .replace('{{welcomePoints}}', welcomeRewards.points.toLocaleString('en-NG'))
              .replace('{{welcomeValueNaira}}', welcomeRewards.rewardValueNaira.toLocaleString('en-NG'))
              .replace(/\{\{referralUrl\}\}/g, escapeHtml(referralUrl)),
          },
        });
      } catch (error) {
        console.error('Welcome email delivery failed:', error.code || 'EMAIL_SEND_FAILED');
      }
    }
    if (registration.referrer && [1, 5, 10].includes(Number(registration.referrer.referral_count))) {
      try {
        const milestone = Number(registration.referrer.referral_count);
        const referralRewards = getReferralRewards(milestone, Boolean(registration.referrer.referred_by));
        await sendTrackedEmail({
          user: registration.referrer,
          emailType: 'referral_milestone',
          eventKey: `referral-milestone:${registration.referrer.id}:${milestone}`,
          subject: `You earned ${referralRewards.points} DART referral points`,
          content: {
            heading: `${referralRewards.points} points earned!`,
            paragraphs: [
              `Your referral link has brought ${milestone} ${milestone === 1 ? 'person' : 'people'} onto the waitlist. Thanks for helping the DART community grow.`,
              `That is ${referralRewards.points} points, currently valued at an estimated ₦${referralRewards.rewardValueNaira.toLocaleString('en-NG')}. Each successful referral earns 2 points, valued at ₦50 per point.`,
              'Points are not cash or withdrawable before the DART app launches. After launch, withdrawals require downloading the app and completing and verifying your profile. Eligible points can also be used toward an order.',
            ],
            buttonText: 'View your points and queue position',
            buttonUrl: `${appBaseUrl}/waitlist`,
          },
        });
      } catch (error) {
        console.error('Referral milestone email delivery failed:', error.code || 'EMAIL_SEND_FAILED');
      }
    }
    const sessionToken = await createSession(user.id);
    setSessionCookie(res, sessionToken);
    res.redirect(stateRow.return_to === '/admin' ? '/admin' : '/waitlist');
  } catch (error) {
    console.error('Google sign-in failed:', error.name || 'Error');
    res.redirect(getSignupRedirect('failed', stateRow.return_to));
  }
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('Request failed:', JSON.stringify({
    method: req.method,
    path: req.path,
    name: err.name || 'Error',
    code: typeof err.code === 'string' ? err.code : 'unknown',
    syscall: typeof err.syscall === 'string' ? err.syscall : undefined,
    address: typeof err.address === 'string' ? err.address : undefined,
    port: Number.isInteger(err.port) ? err.port : undefined,
  }));
  res.status(err.status || 500).json({ error: 'The request could not be completed.' });
});

let server;
async function startServer() {
  await ensureDatabase();
  server = app.listen(port, host, () => {
    console.log(`DART waitlist server listening at ${appBaseUrl}`);
    if (!googleEnabled) {
      console.warn('Google sign-in is disabled: configure the OAuth variables in .env.');
    }
  });
}

module.exports = app;

if (!isVercel) {
  let shutdownStarted = false;
  function shutdown(signal) {
    if (shutdownStarted) return;
    shutdownStarted = true;
    console.log(`Received ${signal}; shutting down.`);
    if (!server) {
      db.close().catch((error) => {
        console.error('Database shutdown failed:', error.name || 'Error');
        process.exitCode = 1;
      });
      return;
    }
    server.close((error) => {
      if (error) {
        console.error('HTTP server shutdown failed:', error.name || 'Error');
        process.exitCode = 1;
      }
      db.close().catch((closeError) => {
        console.error('Database shutdown failed:', closeError.name || 'Error');
        process.exitCode = 1;
      });
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  startServer().catch((error) => {
    console.error('Server startup failed:', error.name || 'Error');
    process.exitCode = 1;
    db.close().catch((closeError) => {
      console.error('Database shutdown failed:', closeError.name || 'Error');
      process.exitCode = 1;
    });
  });
}
