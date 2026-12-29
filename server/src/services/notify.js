import nodemailer from 'nodemailer';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { config } from '../config.js';

let io = null;
export function setIo(server) { io = server; }

const transporter = config.smtp.host && config.smtp.pass
  ? nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    auth: { user: config.smtp.user, pass: config.smtp.pass },
  })
  : null;

// The demo accounts' domain (seed.js) does not exist, so mail to it would only bounce back: it goes to the console.
const isDemoAddress = (email) => /@redrive\.ps$/i.test(email);

// Brevo's email API works over HTTPS, so it also sends from Render's free plan, which blocks the SMTP ports.
// It answers 201 with a messageId when the email is accepted.
async function sendBrevo(to, subject, text) {
  const { apiKey, url, senderEmail, senderName } = config.brevo;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { email: senderEmail, name: senderName }, to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    console.error('[email] Brevo error', res.status, data.code || '', data.message || '');
  }
}

// Brevo when BREVO_API_KEY is set, else SMTP (Gmail) when set, else the console.
// Like sendSms, a failure is logged and not thrown, so it never stops what the user was doing.
export async function sendEmail(to, subject, text) {
  if ((!config.brevo.apiKey && !transporter) || isDemoAddress(to)) {
    console.log(`[email -> ${to}] ${subject}: ${text}`);
    return;
  }
  try {
    if (config.brevo.apiKey) await sendBrevo(to, subject, text);
    else await transporter.sendMail({ from: config.smtp.from, to, subject, text });
  } catch (e) { console.error('[email] not sent:', e.responseCode || e.code || '', e.message); }
}

// TweetSMS JSON API (Jawwal and Ooredoo): numbers without "+". It always answers HTTP 200; code 999 means accepted.
async function sendTweetSms(phone, text) {
  const { apiKey, sender, url } = config.tweetSms;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, sender, message: text, to: String(phone).replace(/^\+/, '') }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (Number(data.code) !== 999) console.error('[sms] TweetSMS error', data.code ?? `HTTP ${res.status}`, data.msg || '');
}

export async function sendSms(phone, text) {
  if (config.tweetSms.apiKey) {
    try { await sendTweetSms(phone, text); } catch (e) { console.error('[sms] TweetSMS failed:', e.message); }
    return;
  }
  const { sid, token, from } = config.twilio;
  if (!sid || !token || !from) {
    console.log(`[sms -> ${phone}] ${text}`);
    return;
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: phone, From: from, Body: text }),
  });
  if (!res.ok) console.error('[sms] Twilio error', res.status, await res.text());
}

// Every notification is saved, pushed in real time, and copied by email (SR-05.7). The email goes out in the
// background so the in-app push is never held up by the mail server; a mail failure is logged, not thrown.
export async function notify(userId, { title, body, link, type = 'general' }) {
  const n = await Notification.create({ user: userId, title, body, link, type });
  if (io) io.to(String(userId)).emit('notification', n);
  User.findById(userId).select('email status').lean()
    .then((user) => user && user.status !== 'deleted' && sendEmail(user.email, title, [body, link && `${config.clientUrl}${link}`].filter(Boolean).join('\n\n')))
    .catch((e) => console.error('[email] notification copy failed:', e.message));
  return n;
}

export async function notifyAdmins(payload) {
  const admins = await User.find({ role: 'admin' }).select('_id');
  await Promise.all(admins.map((a) => notify(a._id, payload)));
}
