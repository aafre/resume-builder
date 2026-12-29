#!/usr/bin/env node
// Supabase Auth emails: layout.html + the copy below.
//   node build.js                 write the .html files
//   node build.js --check         fail if they are stale or invalid
//   node build.js --push <ref>    PATCH them to a hosted project (needs SUPABASE_ACCESS_TOKEN)
const fs = require('fs');
const path = require('path');

const strong = (s) => `<strong style="color:#0c0c0c;font-weight:700;">${s}</strong>`;
const EMAIL = strong('{{ .Email }}');

// Key = Supabase's name for the template (mailer_templates_<key>_content).
const templates = {
  magic_link: {
    file: 'magic-link.html',
    subject: 'Sign in to EasyFreeResume',
    eyebrow: 'Sign in',
    heading: 'Sign in to EasyFreeResume',
    preview: 'Your sign-in link. It works once and expires in 1 hour.',
    body: `Use the button below to sign in as ${EMAIL}. The link works once and expires in 1 hour.`,
    button: 'Sign in',
    note: `If you didn't ask to sign in, you can ignore this email.`,
  },
  confirmation: {
    file: 'confirm-signup.html',
    subject: 'Confirm your email for EasyFreeResume',
    eyebrow: 'New account',
    heading: 'Confirm your email',
    preview: 'One click to finish creating your free account.',
    body: `Confirm ${EMAIL} to finish creating your free account. You can then save up to 5 resumes and open them on any device. The link works once and expires in 1 hour.`,
    button: 'Confirm email',
    note: `If you didn't create an account, you can ignore this email.`,
  },
  recovery: {
    file: 'reset-password.html',
    subject: 'Reset your EasyFreeResume password',
    eyebrow: 'Password reset',
    heading: 'Reset your password',
    preview: 'Your reset link. It works once and expires in 1 hour.',
    body: `Use the button below to choose a new password for ${EMAIL}. The link works once and expires in 1 hour.`,
    button: 'Reset password',
    note: `If you didn't ask for this, ignore this email and your password stays the same. Don't share the link with anyone.`,
  },
  email_change: {
    file: 'change-email.html',
    subject: 'Confirm your new email for EasyFreeResume',
    eyebrow: 'Email change',
    heading: 'Confirm your new email',
    preview: 'Confirm the new email address on your account.',
    // .Email is the OLD address, and is empty when an anonymous user adds one.
    body: `Confirm the change of your account email{{ if .Email }} from ${EMAIL}{{ end }} to ${strong('{{ .NewEmail }}')}. If you get this email at both addresses, confirm from each one. The link expires in 1 hour.`,
    button: 'Confirm new email',
    note: `If you didn't ask for this change, don't click the button.`,
  },
  invite: {
    file: 'invite.html',
    subject: `You're invited to EasyFreeResume`,
    eyebrow: 'Invitation',
    heading: `You're invited to EasyFreeResume`,
    preview: 'Accept the invitation to create your free account.',
    body: `Accept the invitation to create a free account for ${EMAIL}. The link works once and expires in 1 hour.`,
    button: 'Accept invitation',
    note: `If you weren't expecting this, you can ignore this email.`,
  },
  reauthentication: {
    file: 'reauthentication.html',
    subject: 'Your EasyFreeResume verification code',
    eyebrow: 'Verification',
    heading: 'Your verification code',
    preview: 'Enter this code to confirm it is you.',
    body: 'Enter this code to confirm it is you. It expires in 1 hour.',
    note: `If you didn't ask for a code, ignore this email. Don't share the code with anyone.`,
  },
};

// Go's html/template strips HTML comments, so Outlook VML buttons can't work here.
// mso-padding-alt gives Outlook the padding it ignores on <a>.
const button = (label) => `              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" bgcolor="#00d47e" style="background-color:#00d47e;border-radius:8px;mso-padding-alt:14px 32px;">
                    <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 32px;color:#0c0c0c;font-size:16px;line-height:20px;font-weight:700;text-decoration:none;border-radius:8px;">${label}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;color:#6d6d6d;font-size:14px;line-height:1.6;">Button not working? Paste this link into your browser:<br><a href="{{ .ConfirmationURL }}" style="color:#007a48;word-break:break-all;">{{ .ConfirmationURL }}</a></p>`;

const code = `              <p style="margin:0;padding:20px;background-color:#f6f6f5;border-radius:12px;color:#0c0c0c;font-family:'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace;font-size:32px;line-height:40px;letter-spacing:0.15em;text-align:center;">{{ .Token }}</p>`;

const layout = fs.readFileSync(path.join(__dirname, 'layout.html'), 'utf8').replace(/\r\n/g, '\n');
const render = (t) => {
  const parts = { ...t, action: t.button ? button(t.button) : code };
  return layout.replace(/%([a-z]+)%/g, (_, k) => {
    if (!parts[k]) throw new Error(`${t.file}: missing "${k}"`);
    return parts[k];
  });
};

async function main([mode, ref]) {
  if (mode === '--push') {
    const token = process.env.SUPABASE_ACCESS_TOKEN;
    if (!/^[a-z]{20}$/.test(ref || '') || !token) {
      throw new Error('Usage: SUPABASE_ACCESS_TOKEN=... node build.js --push <project-ref>');
    }
    const body = {};
    for (const [key, t] of Object.entries(templates)) {
      body[`mailer_subjects_${key}`] = t.subject;
      body[`mailer_templates_${key}_content`] = render(t);
    }
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const saved = await res.json();
    const wrong = Object.keys(body).filter((k) => saved[k] !== body[k]);
    if (wrong.length) throw new Error(`Not saved as sent: ${wrong.join(', ')}`);
    if (saved.mailer_otp_exp !== 3600) {
      console.warn(`WARNING: emails say "1 hour" but link expiry is ${saved.mailer_otp_exp}s`);
    }
    console.log(`Pushed ${Object.keys(templates).length} templates to ${ref}`);
    return;
  }

  for (const t of Object.values(templates)) {
    const file = path.join(__dirname, t.file);
    const html = render(t);
    if (mode === '--check') {
      if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== html) {
        throw new Error(`${t.file} is stale: run node build.js`);
      }
    } else {
      fs.writeFileSync(file, html);
    }
  }
  console.log(`${mode === '--check' ? 'Checked' : 'Built'} ${Object.keys(templates).length} templates`);
}

module.exports = { templates, render };
if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
