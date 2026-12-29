# Supabase Auth emails

`layout.html` holds the shared design (tokens from `DESIGN.md`). `build.js` holds the subject and copy for each email. The other `.html` files are generated; don't edit them.

| Supabase template | File | Sent by the app today |
|---|---|---|
| Magic link | `magic-link.html` | Yes, sign-in for an existing user |
| Confirm sign up | `confirm-signup.html` | Yes, first sign-in for a new email |
| Reset password | `reset-password.html` | No |
| Change email address | `change-email.html` | No |
| Invite user | `invite.html` | Only from the dashboard |
| Reauthentication | `reauthentication.html` | No |

## Change an email

```bash
cd email-templates
npm run build   # regenerate the .html files
npm test        # fails if they are stale
```

## Publish

Saving to git doesn't change what Supabase sends. Push to one project at a time, DEV first:

```bash
SUPABASE_ACCESS_TOKEN=... node build.js --push <project-ref>
```

This updates only the subject and body of the six templates, and warns if the project's link expiry isn't the 1 hour the copy promises. You can also paste each file into **Authentication → Email Templates**, with the subject from `build.js`.

## Rules

- Supabase renders these with Go's `html/template`, which strips HTML comments. Outlook conditional comments and VML never reach the inbox.
- Write site links as `https://easyfreeresume.com/...`. `{{ .SiteURL }}` can end in a slash, which turns `/about` into a 404.
- Use hex colours. `#6d6d6d` is `ink/60` on white; Outlook ignores `rgba()`.
- In the change email template, `{{ .Email }}` is the old address and `{{ .NewEmail }}` the new one.
- All variables: [Supabase docs](https://supabase.com/docs/guides/auth/auth-email-templates).
