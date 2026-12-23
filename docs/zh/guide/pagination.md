---
title: "用 TypeScript 分页获取 MediaWiki 分类成员"
description: "用 mw.Api 和 ApiQueryContinue 遍历 list=categorymembers，原样传回 continue 和 cmcontinue，判断何时结束分页。"
---

# 用 mw.Api 分页获取分类成员

即使设置了 `cmlimit: "max"`，`list=categorymembers` 也可能需要多次请求才能返回全部成员。每次都使用相同的分类和字段设置，把上一次响应中的 [`continue` 对象](/api/core/ApiQueryContinue) 整体传回。

## 用 TypeScript 收集所有标题

下面的函数可用于已加载 `mw.Api` 的 [MediaWiki 小工具](/guide/examples)。调用时传入带命名空间的完整分类名。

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

第一次请求没有游标。此后每次请求都原样带回通用令牌 `continue` 和模块游标 `cmcontinue`，无需解析它们。[分类成员类型](/api/core/ApiCategoryMember) 中的 `title` 是可选字段，因为返回哪些字段取决于 `cmprop`。写入数组前检查它是否存在，返回值就可以保持为 `string[]`。

## 为什么收到 batchcomplete 还要继续请求

在一份[真实的分类成员响应](https://github.com/BearBin1215/types-mediawiki-response/blob/main/tests/fixtures/core/query/categorymembers.json)里，下面两个字段同时出现。

```json
{
  "batchcomplete": true,
  "continue": {
    "cmcontinue": "page|2a2e503a4644042a483a010e01dcc0dcdcdc|14588",
    "continue": "-||"
  }
}
```

`batchcomplete` 表示当前这批页面的数据已经返回完毕。分类列表仍有后续结果，此时退出循环会漏掉一部分标题。即使某一批列表为空，也要等到响应顶层不再出现 `continue` 才结束分页。

如果改用 `generator=categorymembers`，模块游标会变为 `gcmcontinue`，结果位于 [`query.pages`](/guide/query)。整体传回续传对象也能保留各个 `prop=` 模块的游标。如果泛型客户端在循环里报 TS7022，参见[解决循环推断的三种方法](/guide/qa)。
