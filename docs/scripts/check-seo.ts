// 校验最终 HTML，覆盖 Rspress 默认注入的标签和主题渲染出的链接。
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseFragment } from "parse5";
import {
  BASE,
  canonicalHref,
  CANONICAL_ORIGIN,
  IS_MIRROR,
  siteHref,
  ZH_PREFIX,
} from "./site-config.ts";

/** 只解析 head，避免为每个类型页的完整侧边栏建树。保留同名标签以发现重复注入。 */
function readHead(html: string) {
  const tags = new Map<string, string[]>();
  const head = html.slice(0, html.indexOf("</head>"));
  for (const node of parseFragment(head).childNodes) {
    if (!("tagName" in node)) continue;
    const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    let key: string;
    let value: string;
    if (node.tagName === "meta") {
      key = attrs.name ?? attrs.property;
      value = attrs.content;
    } else if (node.tagName === "link") {
      key = attrs.rel === "alternate" ? attrs.hreflang : attrs.rel;
      value = attrs.href;
    } else if (node.tagName === "title") {
      key = "title";
      const text = node.childNodes[0];
      value = text && "value" in text ? text.value : "";
    } else continue;
    if (key) tags.set(key, [...(tags.get(key) ?? []), value]);
  }
  return tags;
}

export function checkSeo(buildDir: string, routes: string[]): void {
  const file = (name: string) => path.join(buildDir, name);
  const sitemap = file("sitemap.xml");
  const robots = file("robots.txt");
  assert(existsSync(file("favicon.ico")), "Missing favicon.ico");
  assert(existsSync(file("og.png")), "Missing og.png");
  assert.equal(existsSync(sitemap), !IS_MIRROR, "Unexpected sitemap.xml state");
  assert.equal(existsSync(robots), !IS_MIRROR, "Unexpected robots.txt state");
  if (!IS_MIRROR) {
    const locs = Array.from(
      readFileSync(sitemap, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g),
      (m) => m[1],
    );
    assert.deepEqual(locs.sort(), routes.map(canonicalHref).sort(), "Wrong sitemap URLs");
    assert(
      readFileSync(robots, "utf8").includes(`Sitemap: ${siteHref("/sitemap.xml")}`),
      "Wrong sitemap in robots.txt",
    );
  }

  const pages = new Set(routes);
  assert(pages.has("/index.html"), "Missing home page");
  const titles = new Set<string>();
  for (const route of routes) {
    const zh = route.startsWith(`${ZH_PREFIX}/`);
    const lang = zh ? "zh" : "en";
    const enRoute = zh ? route.slice(ZH_PREFIX.length) : route;
    const zhRoute = ZH_PREFIX + enRoute;
    assert(pages.has(zh ? enRoute : zhRoute), `${route} missing translation`);
    const html = readFileSync(file(route), "utf8");
    const tags = readHead(html);
    const expect = (key: string, value?: string) =>
      assert.deepEqual(tags.get(key), value === undefined ? undefined : [value], `${route} ${key}`);
    const title = tags.get("title")?.[0];
    const desc = tags.get("description")?.[0];
    assert(title?.trim() && title !== "types-mediawiki-response", `${route} missing page title`);
    assert(!titles.has(`${lang}/${title}`), `${route} duplicate title ${title}`);
    titles.add(`${lang}/${title}`);
    assert(desc?.trim() && !desc.includes("Defined in:"), `${route} invalid description`);
    expect("title", title);
    expect("description", desc);
    expect("og:title", title);
    expect("og:description", desc);
    expect("og:url", canonicalHref(route));
    expect("og:image", `${CANONICAL_ORIGIN}/og.png`);
    expect("twitter:card", "summary_large_image");
    expect("icon", `${BASE}favicon.ico`);
    expect("canonical", canonicalHref(route));
    expect("en", siteHref(enRoute));
    expect("zh", siteHref(zhRoute));
    expect("x-default", canonicalHref(enRoute));
    expect("robots", IS_MIRROR ? "noindex, follow" : undefined);
    expect("sitemap", IS_MIRROR ? undefined : siteHref("/sitemap.xml"));
    assert(!/href="[^"]*\/docs\/(en|zh)\/api\//.test(html), `${route} links to generated Markdown`);
    if (enRoute === "/api/index.html") {
      assert(
        html.includes(`/docs/scripts/api-overview/${lang}.md"`),
        `${route} missing overview edit link`,
      );
    }
  }
  console.log(`[seo] checked ${routes.length} HTML pages`);
}
