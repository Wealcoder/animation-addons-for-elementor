/**
 * Fallback for the Blogs card, shown whenever the live read from
 * animation-addons.com fails, times out, or answers with something
 * unrenderable — see hooks/useRemoteData.js and lib/blogService.js.
 *
 * Thumbnails are imported, not linked, so this path stays intact on a site
 * that cannot reach the blog at all: a remote URL here would fail for exactly
 * the same reason the API call just did.
 *
 * `createAt` uses the long month form on purpose — `mapWpPostsToBlogs()`
 * formats remote dates with `toLocaleDateString(… month: "long" …)`, so the
 * two paths render identically rather than the fallback being spottable.
 *
 * Image basenames match each post's own slug, so the pairing needs no lookup.
 */
import Mcp from "../../../../../public/images/fallback-blogs/animation-addons-mcp.webp";
import FreeVsPro from "../../../../../public/images/fallback-blogs/free-vs-pro.webp";
import AtomicForms from "../../../../../public/images/fallback-blogs/elementor-atomic-forms.webp";
import Pricing from "../../../../../public/images/fallback-blogs/animation-addons-pricing.webp";

export const LatestBlogList = [
  {
    title:
      "Introducing the Animation Addons MCP: Build Elementor Pages With Claude or ChatGPT",
    thumbnail: Mcp,
    createAt: "November 30, 2026",
    readingTime: "12 min read",
    url: "https://animation-addons.com/blog/animation-addons-mcp/",
  },
  {
    title:
      "Animation Addons Free vs Pro: What You Get Without Paying and When Pro Is Worth It",
    thumbnail: FreeVsPro,
    createAt: "November 11, 2026",
    readingTime: "10 min read",
    url: "https://animation-addons.com/blog/free-vs-pro/",
  },
  {
    title:
      "Elementor Atomic Forms: Pro Tutorial and a Free Alternative for Elementor 4",
    thumbnail: AtomicForms,
    createAt: "November 26, 2026",
    readingTime: "11 min read",
    url: "https://animation-addons.com/blog/elementor-atomic-forms/",
  },
  {
    title:
      "Animation Addons Pricing Explained (2026): Annual vs Lifetime, Site Limits, Renewals and Refunds",
    thumbnail: Pricing,
    createAt: "November 17, 2026",
    readingTime: "9 min read",
    url: "https://animation-addons.com/blog/animation-addons-pricing/",
  },
];
