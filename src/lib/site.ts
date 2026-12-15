/** Site-wide constants for SEO and feeds. */
export const SITE_NAME = 'Hybrid Racing Co';
export const SITE_DESCRIPTION =
  'Independent HYROX and hybrid racing coverage: training, races and news, gear.';
export const SITE_LOCALE = 'en_GB';

/** True when a frontmatter value is still a bracketed placeholder such as "[AUTHOR NAME]". */
export function isPlaceholder(value: string | undefined): boolean {
  return !value || /^\[.*\]$/.test(value.trim());
}

/**
 * Newsletter signup endpoint: the SignupUrl output of the infra/newsletter stack, with a trailing
 * slash. PUBLIC_NEWSLETTER_ENDPOINT overrides it; set it to an empty string to make the form UI only.
 */
export const NEWSLETTER_ENDPOINT: string =
  import.meta.env.PUBLIC_NEWSLETTER_ENDPOINT ?? 'https://an2wyealovphccas42jbfdjxq40lbuwi.lambda-url.us-east-1.on.aws/';
