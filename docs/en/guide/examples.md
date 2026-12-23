---
title: "mw.Api examples with TypeScript and JSDoc"
description: "Read wikitext in a TypeScript gadget, query backlinks in plain JavaScript using JSDoc, and type a Node.js bot that calls the MediaWiki Action API."
---

# MediaWiki gadget and bot examples

The repository ships three minimal consumer projects under [`examples/`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples), covering three common consumption scenarios:

| Example                                                                                           | Scenario                                   | Typing pattern                                                        |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| [`web-ts`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/web-ts)     | A gadget written in TS and bundled for use | `import type { ApiXxxResponse }` + `as` assertion on `mw.Api` results |
| [`web-js`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/web-js)     | A gadget kept in plain JS                  | JSDoc `/** @type {X} */` cast, hover hints in the IDE                 |
| [`node-bot`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/node-bot) | A client script running on Node            | Generic argument on a request wrapper: `request<ApiXxxResponse>(...)` |

## web-ts: gadget in TypeScript

On a page with `mw.Api` loaded, use `action=parse` to read the wikitext of a page. During development, `types-mediawiki` types the global `mw` object and `types-mediawiki-response` provides [`ApiParseResponse`](/api/core/ApiParseResponse).

```ts
import type { ApiParseResponse } from "types-mediawiki-response";

async function getWikitext(title: string): Promise<string | undefined> {
  const api = new mw.Api();
  const res = (await api.get({
    action: "parse",
    page: title,
    prop: "wikitext",
    formatversion: "2",
  })) as ApiParseResponse;
  return res.parse.wikitext;
}
```

Hover over `res.parse.wikitext` to see `string | undefined`. The bundler erases the type import. The full example also shows how to [enable GlobalUsage](/guide/ext-packs) and submit an edit with `postWithToken`.

## web-js: gadget in plain JavaScript

Use JSDoc to type an `mw.Api` result in plain JavaScript. This function returns the first batch of titles linking to the given page.

```js
// @ts-check
/** @typedef {import("types-mediawiki-response").ApiQueryResponseWithResult} ApiQueryResponseWithResult */

/** @param {string} from */
async function whatLinksHere(from) {
  const api = new mw.Api();
  const res = /** @type {ApiQueryResponseWithResult} */ (
    await api.get({
      action: "query",
      list: "backlinks",
      bltitle: from,
      formatversion: "2",
    })
  );
  return (res.query.backlinks ?? []).map((backlink) => backlink.title);
}
```

Place `@type` immediately before the parenthesized expression so the editor can infer the fields of `backlink`. The `@typedef` import is only used for type checking. For subsequent batches, pass back the entire `continue` object as in the [pagination guide](/guide/pagination).

## node-bot: bot client on Node

There is no `mw.Api` global class like a MediaWiki page provides: a hand-rolled `Bot` class wraps `fetch` and takes the response type as a generic argument — `request<ApiQueryResponseWithResult>({ action: "query", … })`.

It covers the pieces a bot actually needs: a descriptive `User-Agent`, `meta=tokens` for the CSRF token, `QueryPage<"revisions">` to scope `query.pages` to the requested props, and an `edit.result` check.

## Try them

```bash
git clone https://github.com/BearBin1215/types-mediawiki-response.git
cd types-mediawiki-response
pnpm install
pnpm build && pnpm check:examples   # builds the package, typechecks all three
```

To check a single example: `cd examples/web-ts && pnpm typecheck`.
