---
title: "mw.Api 示例教程 · TypeScript 与 JSDoc"
description: "在 TypeScript 小工具中获取 wikitext，用 JSDoc 为 JavaScript 反向链接查询添加类型提示，了解 Node.js 机器人如何调用 MediaWiki Action API。"
---

# MediaWiki 小工具与机器人示例

仓库在 [`examples/`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples) 下附带了三个最小的消费方工程，对应三种常见消费场景：

| 示例                                                                                              | 场景                           | 类型标注方式                                                  |
| ------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------- |
| [`web-ts`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/web-ts)     | 用 TS 编写、构建后使用的小工具 | `import type { ApiXxxResponse }` + 对 `mw.Api` 结果 `as` 断言 |
| [`web-js`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/web-js)     | 纯 JS 小工具                   | JSDoc `/** @type {X} */` 断言，IDE 内悬浮获得类型提示         |
| [`node-bot`](https://github.com/BearBin1215/types-mediawiki-response/tree/main/examples/node-bot) | 跑在 Node 上的客户端脚本       | 请求封装上的泛型参数：`request<ApiXxxResponse>(...)`          |

## web-ts：TypeScript 小工具

在已加载 `mw.Api` 的页面中，用 `action=parse` 读取页面的 wikitext。开发时，`types-mediawiki` 提供全局对象 `mw` 的类型，`types-mediawiki-response` 提供 [`ApiParseResponse`](/api/core/ApiParseResponse)。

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

将鼠标悬停在 `res.parse.wikitext` 上可以看到 `string | undefined`。`import type` 会在构建时擦除。完整示例还演示了[激活 GlobalUsage 扩展](/guide/ext-packs)和用 `postWithToken` 提交编辑。

## web-js：纯 JavaScript 小工具

纯 JavaScript 小工具可以用 JSDoc 为 `mw.Api` 的返回值添加类型。下面的函数获取第一批链接到指定页面的标题。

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

把 `@type` 放在带括号的表达式前，编辑器就能推断出 `backlink` 的字段。`@typedef` 中的 `import` 只用于类型检查。获取后续批次时，按[分页查询教程](/guide/pagination)传回完整的 `continue` 对象。

## node-bot：Node 上的机器人客户端

没有 MediaWiki 网页提供的 `mw.Api` 全局类，手写的 `Bot` 类封装 `fetch`，把响应类型作为泛型参数传入：`request<ApiQueryResponseWithResult>({ action: "query", … })`。

覆盖机器人实际需要的几块东西：规范的 `User-Agent`、取 CSRF token 的 `meta=tokens`、把 `query.pages` 限定到实际请求 prop 的 `QueryPage<"revisions">`，以及 `edit.result` 检查。

## 本地试用

```bash
git clone https://github.com/BearBin1215/types-mediawiki-response.git
cd types-mediawiki-response
pnpm install
pnpm build && pnpm check:examples   # 构建本包，随后对三个示例做类型检查
```

只查一个示例：`cd examples/web-ts && pnpm typecheck`。
