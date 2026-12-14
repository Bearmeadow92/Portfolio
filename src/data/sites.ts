/**
 * @file Live websites Jesse runs, shown under "Live sites" in the Work section.
 *
 * These are real sites on their own domains, so each card links out instead of opening
 * in the launcher. Screenshots live in public/sites/ and are served from this site
 * (the CSP allows images from 'self' only). To add a site, add an entry and a
 * screenshot about 1200 px wide.
 */

export interface LiveSite {
  name: string;
  /** Full https URL. Shown without the scheme as the card's label. */
  url: string;
  /** One short phrase: what kind of site it is. */
  tag: string;
  /** Two or three sentences: what it is, who it is for, and what is worth noticing. */
  blurb: string;
  /** Path under public/, with the image's real pixel size so the layout never jumps. */
  image: { src: string; width: number; height: number; alt: string };
}

export const liveSites: readonly LiveSite[] = [
  {
    name: "NextGenTechnologist",
    url: "https://nextgentechnologist.com",
    tag: "My blog and community",
    blurb:
      "Learn tech at your own pace. Friendly guides, short explainer videos, and a Discord community for anyone getting into tech or curious how it works, plus a resource library and books and gear picks. An admin login lets me publish new posts without touching code.",
    image: { src: "/sites/nextgentechnologist.webp", width: 1200, height: 492, alt: "NextGenTechnologist homepage: Learn tech at your own pace, beside the newest explainer video" },
  },
  {
    name: "Sacred Stretch Yoga",
    url: "https://sacredstretchyoga.com",
    tag: "Yoga site for my fiancé",
    blurb:
      "A calm home for a yoga practice: breathe deeply, move mindfully. Constellations drift and a breathing ring pulses behind the content, About, and blog pages. An admin login lets my fiancé post new content without needing me.",
    image: { src: "/sites/sacredstretchyoga.webp", width: 1200, height: 524, alt: "Sacred Stretch Yoga homepage with a starry, animated backdrop" },
  },
];
