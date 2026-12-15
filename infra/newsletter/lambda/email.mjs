/**
 * The welcome email: says hello, asks the reader to confirm, and links to unsubscribe.
 * Colours and wording follow the site (ink #101214, ground #F3F4F1, accent #C6F432).
 */
const DISCLAIMER =
  'Hybrid Racing Co is an independent publication and is not affiliated with or endorsed by HYROX.';

export function welcomeEmail({ siteUrl, confirmUrl, unsubscribeUrl }) {
  const subject = 'Confirm your subscription to The Weekly Split';

  const text = `Welcome to The Weekly Split.

One email a week from Hybrid Racing Co. Training, race news and gear, in that order.

Please confirm your subscription so we know this address is yours:
${confirmUrl}

If you didn't sign up, ignore this email. Your address won't be added to the list.

While you wait for the first issue, read the latest at ${siteUrl}

${DISCLAIMER}
Unsubscribe: ${unsubscribeUrl}
`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#F3F4F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F4F1;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Inter,Arial,Helvetica,sans-serif;color:#101214;">
<tr><td style="padding-bottom:20px;border-bottom:2px solid #101214;font-size:22px;font-weight:800;letter-spacing:0.5px;">
HYBRID <span style="background:#C6F432;padding:0 4px;">RACING</span> CO
</td></tr>
<tr><td style="padding-top:28px;font-size:28px;line-height:1.15;font-weight:800;text-transform:uppercase;">
Welcome to The Weekly Split
</td></tr>
<tr><td style="padding-top:12px;font-size:17px;line-height:1.55;color:#3D434A;">
One email a week from Hybrid Racing Co. Training, race news and gear, in that order.
</td></tr>
<tr><td style="padding-top:20px;font-size:17px;line-height:1.55;">
Please confirm your subscription so we know this address is yours.
</td></tr>
<tr><td style="padding-top:20px;">
<a href="${confirmUrl}" style="display:inline-block;background:#101214;color:#F3F4F1;font-size:16px;font-weight:700;text-decoration:none;padding:14px 24px;">Confirm your subscription</a>
</td></tr>
<tr><td style="padding-top:20px;font-size:15px;line-height:1.55;color:#3D434A;">
If you didn't sign up, ignore this email. Your address won't be added to the list.
</td></tr>
<tr><td style="padding-top:20px;font-size:15px;line-height:1.55;">
While you wait for the first issue, <a href="${siteUrl}" style="color:#101214;">read the latest on the site</a>.
</td></tr>
<tr><td style="padding-top:32px;margin-top:32px;border-top:1px solid #C4C9C1;font-size:13px;line-height:1.5;color:#555B63;">
<p style="margin:16px 0 8px;">${DISCLAIMER}</p>
<p style="margin:0;"><a href="${unsubscribeUrl}" style="color:#555B63;">Unsubscribe</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

  return { subject, text, html };
}
