---
title: "Paginate MediaWiki categorymembers with TypeScript"
description: "Use mw.Api and ApiQueryContinue to read every batch of category members. Pass back continue and cmcontinue together and know when to stop."
---

# Paginate category members with mw.Api

Even with `cmlimit: "max"`, `list=categorymembers` can take several requests. To collect all the titles, keep the category and requested fields fixed and send back the entire [`continue` object](/api/core/ApiQueryContinue) from the previous response.

## Read every batch in TypeScript

This example runs in a [MediaWiki gadget](/guide/examples) with `mw.Api` available. Pass the full category title, including its namespace.

```ts
import type { ApiQueryContinue, ApiQueryResponseWithResult } from "types-mediawiki-response";

async function categoryTitles(category: string): Promise<string[]> {
  const api = new mw.Api();
  const titles: string[] = [];
  let cursor: ApiQueryContinue | undefined;

  do {
    const res = (await api.get({
      action: "query",
      list: "categorymembers",
      cmtitle: category,
      cmprop: "title",
      cmlimit: "max",
      formatversion: "2",
      ...cursor,
    })) as ApiQueryResponseWithResult;

    for (const member of res.query.categorymembers ?? []) {
      if (member.title !== undefined) titles.push(member.title);
    }
    cursor = res.continue;
  } while (cursor);

  return titles;
}

console.log(await categoryTitles("Category:Manual"));
```

The first request sends no cursor. Each subsequent request includes the generic `continue` token and the module cursor `cmcontinue`. Treat both as opaque values. The [member type](/api/core/ApiCategoryMember) makes `title` optional because the fields depend on `cmprop`. Checking the field keeps the result a `string[]`.

## Why batchcomplete can appear before the last batch

These two fields occur together in a [recorded categorymembers response](https://github.com/BearBin1215/types-mediawiki-response/blob/main/tests/fixtures/core/query/categorymembers.json).

```json
{
  "batchcomplete": true,
  "continue": {
    "cmcontinue": "page|2a2e503a4644042a483a010e01dcc0dcdcdc|14588",
    "continue": "-||"
  }
}
```

`batchcomplete` says the current batch of pages is complete. The list still has more results, so stopping here would drop titles. Stop when the top-level `continue` object disappears, even if the previous batch was empty.

With `generator=categorymembers` the cursor is `gcmcontinue` and the pages appear in [`query.pages`](/guide/query). Passing the entire object back also preserves any `prop=` cursors. If a generic client reports TS7022 in the loop, see [three ways to fix the inference cycle](/guide/qa).
