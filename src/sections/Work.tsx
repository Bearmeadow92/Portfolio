/**
 * @file Work: one typographic index of everything playable and usable on the site.
 *
 * There are no cards. Each project is a single row that inverts on hover, which keeps
 * the page calm and lets the backdrop do the decorating. Rows come straight from the
 * catalog, so adding a project is a data change, not a layout change.
 *
 * Below the rows, "Live sites" shows the real websites Jesse runs as two screenshot
 * cards. Those leave this site, so they are plain links instead of launcher rows.
 */
import { sanitizeScore } from "../lib/sanitize";
import { itemsByKind, type CatalogItem } from "../data/catalog";
import { liveSites, type LiveSite } from "../data/sites";
import { pulse } from "../art/Backdrop";
import { Reveal } from "../components/Reveal";
import { SectionHeading } from "../components/SectionHeading";
import { preload } from "../components/registry";
import { openItem, useActiveItem } from "../lib/launcher";

/** Tools lead, because security is the specialty. Games follow as proof of range. */
const GROUPS = [
  { title: "Tools", note: "Everything runs in your browser. Nothing you type leaves this device.", items: itemsByKind.app, action: "Open" },
  { title: "Games", note: "Canvas and DOM. No game engine, no libraries.", items: itemsByKind.game, action: "Play" },
] as const;

/**
 * Reads a saved best score for a game row.
 * This is a one-off read during render (not a subscription), which is fine because the
 * section re-renders whenever a window closes.
 */
function readBest(id: string): string | null {
  try {
    // Cipher Memory keeps one record per difficulty. The row shows the entry tier.
    const raw = localStorage.getItem(id === "memory" ? "ngt:hs:memory-junior" : `ngt:hs:${id}`);
    // Saved data is untrusted: anything that is not a sane number shows as no score.
    const value = raw ? sanitizeScore(JSON.parse(raw)) : null;
    if (value === null) return null;
    return id === "memory" ? `${value} moves` : value.toLocaleString();
  } catch {
    return null;
  }
}

/**
 * One project row. Pseudocode:
 *   show: number, title, tag (and the best score, for games), blurb, "Open" or "Play"
 *   pointer enters -> start downloading its code (preload) and nudge the backdrop
 *   keyboard focus -> preload too
 *   click          -> open it in the launcher window
 */
function Row({ item, number, action }: { item: CatalogItem; number: number; action: string }) {
  const best = item.kind === "game" ? readBest(item.id) : null;
  /** Start downloading the code chunk as soon as the user shows intent, so the click feels instant. */
  const warm = () => preload(item.id);

  return (
    <li>
      <button
        onClick={() => openItem(item.id)}
        onPointerEnter={() => {
          warm();
          pulse(0.35);
        }}
        onFocus={warm}
        className="row group grid w-full grid-cols-[2.5rem_1fr_auto] items-baseline gap-x-4 gap-y-1 px-2 py-5 text-left sm:px-4 md:grid-cols-[3rem_minmax(0,1.3fr)_minmax(0,1fr)_6rem]"
      >
        <span className="label opacity-60">{String(number).padStart(2, "0")}</span>
        <span>
          <span className="display block text-[clamp(1.5rem,2.6vw,2.25rem)] !leading-none">{item.title}</span>
          <span className="label mt-2.5 flex flex-wrap gap-x-3 gap-y-1 opacity-70">
            <span>{item.tag}</span>
            {best && <span>Best {best}</span>}
          </span>
        </span>
        <span className="col-span-2 col-start-2 max-w-md text-[0.9375rem] leading-snug opacity-75 md:col-span-1 md:col-start-3">{item.blurb}</span>
        <span className="label col-start-3 row-start-1 flex items-center justify-end gap-2 md:col-start-4">
          {action}
          <span className="inline-block transition-transform duration-300 group-hover:translate-x-1.5" aria-hidden>→</span>
        </span>
      </button>
    </li>
  );
}

/**
 * One live website card: screenshot, name, domain, blurb, and a Visit link.
 * Pseudocode:
 *   the whole card is one link to the site, opened in a new tab
 *   rel="noopener noreferrer": the new tab cannot reach back into this page through
 *     window.opener (reverse tabnabbing), and the other site is not told where the
 *     visitor came from
 *   the screenshot has a fixed shape (object-cover), so both cards line up
 */
function SiteCard({ site }: { site: LiveSite }) {
  const domain = site.url.replace(/^https?:\/\//, "");
  return (
    <li>
      <a
        href={site.url}
        target="_blank"
        rel="noopener noreferrer"
        onPointerEnter={() => pulse(0.35)}
        className="group block h-full border border-border bg-bg transition-colors hover:border-accent"
      >
        <span className="block overflow-hidden border-b border-border">
          <img
            src={site.image.src}
            width={site.image.width}
            height={site.image.height}
            alt={site.image.alt}
            loading="lazy"
            decoding="async"
            className="aspect-[16/7] w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
          />
        </span>
        <span className="block p-5 sm:p-6">
          <span className="flex items-baseline justify-between gap-4">
            <span className="display text-[clamp(1.5rem,2.6vw,2.25rem)]">{site.name}</span>
            <span className="label flex shrink-0 items-center gap-2">
              Visit
              <span className="inline-block transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden>↗</span>
            </span>
          </span>
          <span className="label mt-2.5 flex flex-wrap gap-x-3 gap-y-1 opacity-70">
            <span>{domain}</span>
            <span>{site.tag}</span>
          </span>
          <span className="mt-4 block text-[0.9375rem] leading-snug opacity-75">{site.blurb}</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </span>
      </a>
    </li>
  );
}

// Pseudocode: heading "01 Work", then for each group (Tools, then Games) a labeled list of
// rows. `number` counts across both groups, so rows are numbered straight through.
// Last comes "Live sites": a two column grid of cards linking to Jesse's real websites.
export function Work() {
  // Subscribing re-renders the list when a window closes, so new high scores appear.
  useActiveItem();
  let number = 0;

  return (
    <section id="work" className="mx-auto max-w-[1400px] scroll-mt-20 px-5 py-28 sm:px-10">
      <SectionHeading index="01" label="Work" title="Made to be used.">
        Four tools and four games, designed by me and coded with AI. Open any of them right here, no install needed. Below them are the live sites I run.
      </SectionHeading>

      {GROUPS.map((group) => (
        <Reveal key={group.title} className="mb-14 last:mb-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 sm:px-4">
            <h3 className="label text-accent">{group.title}</h3>
            <p className="label opacity-60">{group.note}</p>
          </div>
          <ul className="border-b border-border">
            {group.items.map((item) => (
              <Row key={item.id} item={item} number={++number} action={group.action} />
            ))}
          </ul>
        </Reveal>
      ))}

      <Reveal className="mt-14">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 sm:px-4">
          <h3 className="label text-accent">Live sites</h3>
          <p className="label opacity-60">Real websites on their own domains, with admin logins for posting.</p>
        </div>
        <ul className="grid gap-5 md:grid-cols-2">
          {liveSites.map((site) => (
            <SiteCard key={site.url} site={site} />
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
