import nodemailer from 'nodemailer';

import { env } from '../config/env.js';

export function isMailConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function createTransporter() {
  const isGmail =
    env.SMTP_HOST.includes('gmail.com') ||
    env.SMTP_USER.toLowerCase().endsWith('@gmail.com');

  if (isGmail) {
    return nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
}

export async function sendMail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  if (!isMailConfigured()) {
    console.info('[mail:dev] SMTP not configured — email skipped');
    console.info(`[mail:dev] To: ${input.to}`);
    console.info(`[mail:dev] Subject: ${input.subject}`);
    console.info(`[mail:dev] Body:\n${input.text}`);
    return { delivered: false as const, reason: 'not_configured' as const };
  }

  try {
    const transporter = createTransporter();
    await transporter.sendMail({
      from: env.EMAIL_FROM || env.SMTP_USER,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html ?? input.text.replace(/\n/g, '<br/>'),
    });
    console.info(`[mail] Sent to ${input.to}: ${input.subject}`);
    return { delivered: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[mail] Failed to send to ${input.to}: ${message}`);
    return { delivered: false as const, reason: 'send_failed' as const, error: message };
  }
}
