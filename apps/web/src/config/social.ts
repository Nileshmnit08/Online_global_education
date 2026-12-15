// The official social media accounts. Only a verified URL may be entered here: a platform whose URL is null
// is not shown anywhere on the site (no "#" links, no greyed-out icons). No URL has been verified yet
// (EDU-WEB-040 audit, 2026-12-15). To publish an account, set its url, for example
// 'https://www.linkedin.com/company/<official-handle>'.

export type SocialPlatform = 'facebook' | 'instagram' | 'linkedin' | 'youtube';

export interface SocialLink {
  platform: SocialPlatform;
  label: string;
  url: string | null;
}

export const SOCIAL_LINKS: SocialLink[] = [
  { platform: 'facebook', label: 'Facebook', url: null },
  { platform: 'instagram', label: 'Instagram', url: null },
  { platform: 'linkedin', label: 'LinkedIn', url: null },
  { platform: 'youtube', label: 'YouTube', url: null },
];

/** Only accounts with a verified https address on the platform's own domain are shown. */
const DOMAINS: Record<SocialPlatform, string[]> = {
  facebook: ['facebook.com', 'www.facebook.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
  linkedin: ['linkedin.com', 'www.linkedin.com'],
  youtube: ['youtube.com', 'www.youtube.com'],
};

export function publishedSocialLinks(links: SocialLink[] = SOCIAL_LINKS): (SocialLink & { url: string })[] {
  return links.filter((l): l is SocialLink & { url: string } => {
    if (!l.url) return false;
    try {
      const u = new URL(l.url);
      return u.protocol === 'https:' && DOMAINS[l.platform].includes(u.hostname) && u.pathname.length > 1;
    } catch {
      return false;
    }
  });
}
