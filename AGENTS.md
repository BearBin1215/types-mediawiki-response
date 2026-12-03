# AGENTS.md

本仓库是 MediaWiki Action API 的响应类型库。

本文件是 agent 操作手册，配套知识库为 `dev-docs/authoring.md`。

## 定位及边界

- 针对 `formatversion=2` 编写，不覆盖 fv1；类型覆盖 MediaWiki 1.39–1.47 的字段并集。
- 类型基于真实响应 fixture 手写，不做代码生成。
- 默认覆盖 MediaWiki 核心，不考虑站点深度自定义的场景。扩展字段拆为可选包，消费方通过对应的纯类型导入激活。

## 行为准则

- **拒绝猜测**：字段、枚举、版本事实需要有可靠出处（paraminfo、源码、fixture）；拿不到时分层降级，并如实标注证据级别（见 `dev-docs/authoring.md` §可移植替代）。
- **冲突时回归源码**：docstring、类型声明或旧文档与实测结果冲突时，回到 MediaWiki 源码裁定，不固守单一来源。
- **就近复核、就地纠错**：修改一处时顺便复核同模块的既有声明；修复错误直接改原文，不写脱离上下文就无法理解的会话记录。

## 目录结构

```
├── scripts/fetch-fixtures.ts   # 拉取真实响应样本
├── src/
│   ├── envelope/               # 响应信封
│   ├── common/                 # 共享原子类型
│   ├── core/                   # MediaWiki 核心模块
│   │   └── query/              # 查询框架 + 每个 prop/list/meta 各一个文件（声明合并）
│   └── extensions/             # 按需启用的扩展包
├── tests/
│   ├── core/                   # 与 src/core 同构
│   ├── envelope/               # 信封断言：ApiEnvelope / ApiError / ApiResponseWith
│   ├── extensions/             # 与 src/extensions 同构：扩展包断言
│   ├── fixtures/               # 真实响应样本
│   └── typeutil.ts             # 断言辅助类型（ExtraKeys）
├── dev-docs/                   # 内部开发笔记
├── examples/                   # 消费场景示例
└── docs/                       # 文档站（Rspress，pnpm workspace 子包）
    └── en/ | zh/               # 双语内容，en 为默认语言；api/ 由 typedoc 生成
```

## 命令

```bash
pnpm typecheck      # 类型检查；tests 下的类型断言随此步骤一并验证
pnpm test           # 类型断言（等价 typecheck）
pnpm lint           # oxlint
pnpm format         # oxfmt（--check 仅校验）
pnpm audit:literals # 批量审计：校验 fixture 内联字面量满足 satisfies 声明的类型；新 fixture 须先在脚本 REGISTRY 登记
pnpm audit:paraminfo # 审计：校验固定枚举 *prop 的每个合法值在 src 均有声明键（覆盖 fixture 未涉及的枚举字段）
pnpm check:ext      # 外部消费方 harness：验证扩展按需激活机制（含 emit 擦除）
pnpm check:pack     # 发布安全：build 后用 ATTW 校验各 moduleResolution 下的类型解析
pnpm check:examples # build 后对 examples/ 的消费场景示例做 typecheck（发布形态的集成校验）
pnpm check          # format:check + lint + test + audit:* + check:ext + check:pack + check:examples
pnpm build          # 产出 dist
pnpm fetch:fixtures # 刷新 tests/fixtures/（--check 只校验不写入）
pnpm docs:dev       # 文档站开发服务器（先跑 typedoc 生成 API 参考）
pnpm docs:build     # 文档站构建（产物 docs/build/；正式站与镜像共用）
```

发布前 `pnpm pack --dry-run` 确认产物仅含 `dist/*.d.ts` 与 README。

开发需要 Node >=22；`package.json` 的 `engines` 对消费方保持 `>=20`，两者互不相关。

## 工作流

所有事实都要经过代码与实测验证。动手前先检查本地环境；需要补齐 MediaWiki 源代码或本地部署时，请用户提供或得到许可后自行操作（环境细节见 `dev-docs/authoring.md` §环境与取证）。

新增或扩展一个模块（详细步骤见 `dev-docs/authoring.md` §How-to）：

1. `pnpm fetch:fixtures <路径片段>` 获取该模块的真实响应（只抽取涉及改动的几条，避免全量刷新带入无关变动）。
2. 以 fixture 为准在 `src/core/` 手写类型：每个 action 模块一个文件，query 这类内容较多的设目录，`prop=`/`list=` 字段用声明合并并入共享的 `ApiPage`/`ApiQueryResult`。
3. 在 `tests/` 写类型断言，用 `pnpm typecheck` 验证。

提交前检查（与 CI 检查项保持一致，按改动范围选取）：

- 任何改动：运行 `pnpm format:check`（oxfmt 也覆盖 `docs/` 下的 Markdown 文件）。
- 改 `src/`、`tests/`、`scripts/`：另跑 `pnpm check`（即 CI 的 Check 步骤）。
- 改 `docs/`：另跑 `pnpm docs:build`（先跑 typedoc 生成 API 参考，再构建并检查死链，最后生成 sitemap/robots）。

## 文档分工

- **本文件（AGENTS.md）= 操作手册**：汇集硬性约束、命令与目录结构，每条只写“该怎么做”。
- **`dev-docs/authoring.md` = 知识库**：收录环境与取证、证据与审查、建模规范、维护任务、踩坑清单、已知结论与开放问题。
- **消费方文档**：文档站的 API 参考由 typedoc 从 `.d.ts` 生成（JSDoc 全英文，两语言共享同一份产物），唯一的手写例外是 API 总览页（双语，源码在 `docs/scripts/api-overview/`，由 `generate-api.ts` 按语言注入）；指南页全部手写。

## 编写规范

### JSDoc

- **面向消费方**：`src/` 内只写 API 事实，不写源码依据、不提作者侧项目、不写论证过程、不写开发日记。
- **一体成型**：修改后不留修改痕迹，整体如同一次完工。
- **英文 JSDoc**：`src/` 内的 JSDoc 用英文；开发用脚本内的注释可用中文。
- **通用举例**：只用 mediawiki.org 一族，如链接类字段用 `www.mediawiki.org`，interwiki 前缀用 `mw`。

### 建模与断言

- 字段默认可选（`?`）；仅当基线源码无条件写入该形状，且各版本实测恒定时才必选。合并视图（`ApiPage`/`ApiQueryResult`）成员一律可选。
- 扩展点保留可声明合并的空 interface，不要用 `Record<string, unknown>` 之类的类型封闭。
- **字符串枚举先确定开放还是封闭**：集合由注册表、钩子、站点配置或外部规范决定 → 开放联合 `'known' | … | (string & {})`，并在 JSDoc 里点名该机制；由核心发射代码硬编码、无钩子可改 → **封闭联合**（只列真实值）。封闭前回到源码核实枚举已穷尽，并把依据记录进 `dev-docs/authoring.md` §6。多版本包取**所有支持版本的并集**。
- **共享类型要逐点核对值域**：同一概念可共用（`WatchlistExpiry` 供 `block`/`unblock`/`userrights` 用，见「配置依赖 · 同族字段值域集中」），但每个使用点须为相同值域或仅安全放宽；某点明显更窄（可穷尽）时就地写窄联合（`action=edit` 的 `watchlistexpiry` 用 `Timestamp` 而非 `WatchlistExpiry`）。宽别名不能替代逐字段判断：`(string & {})` 会同时消除各字段的拼写检查与穷尽性检查。
- 断言用手写的 `satisfies` 样本保留字面量精度；导入的 JSON fixture 已被拓宽，只做结构校验。
- 必选性要用类型断言验证（`expectTypeOf<T>().toHaveProperty('x').toEqualTypeOf<…>()`），因为 `satisfies` 样本对可选字段同样通过，无法证明必选。
- 不要用 JSDoc 复述必选性（不写“always present”）：没有 `?` 就表示该字段必选；仅当兄弟字段被 `*prop` 门控时，在类型 docstring 里提一次。
- `ApiXxxResponse` 只建模**成功**时的形状；错误归入 `ApiErrorResponse`，要表达“可能出错”时用 `ApiResponseWith`。
- in-band 消息字段的形式随 `errorformat` 而异（`bc` 为 `{message,params,code,type}`，modern 为 `{code,text|…}`），同一字段写成 `ApiSpecMessage[] | ApiMessage[]`；`formatMessage` 系列（`bc` 为 `{code,info}`）与 GlobalBlock 的 `error.globalblock` 是例外（见 `dev-docs/authoring.md` §3.5）。
- 扩展字段写在自己的包文件里，用 `declare module` 增广进核心接口（键名与落点都收进包内，不要靠消费方手写）。
- 弃用字段照常建模并标 `@deprecated`（注明起始版本与替代项），不要略过；新版本才引入的字段标 `@since MediaWiki X.Y`。版本事实一律用标签表达，不写进叙述句。

### 取证来源

- 参数前缀与合法枚举值以 `action=paraminfo` 为准，不要按字段名或旧文档猜测。
- 完备性与值类型用 paraminfo、探针与同版本 PHP 源码交叉核对；只看 fixture 既会遗漏，也会臆造。
- `list=` 结果不一定位于 `query` 下；参数互斥等约束只能从 `invalidparammix` 得知，此类信息要写进 JSDoc。

### fv2 线格式

- 布尔标记出现即为 `true`，否则不输出该键 → `Flag`；会明确返回 `false` 的配置类真布尔 → `boolean`。判据看源码赋值表达式的右侧，以及该键是否登记进 `META_BC_BOOLS`（core 的标记键大多已登记，登记后才会在 fv2 转为 `true`）：
  - 右侧为 `= true` → `Flag`；
  - 右侧为 `= ''` → 已登记的写作 `Flag`；未登记的 fv2 下保持 `""`，写作 `""` 而非 `Flag`（部分扩展直接 `addValue(…, '')`）；
  - `(bool)` 转换或比较 → `boolean`。
- 字段无值时可能返回空字符串而不是省略整个键 → 建模为 `T | ''`，不要写成单纯的可选。
- 数字偶尔以字符串返回，列表默认是数组 → 一律以 fixture 为准，不臆测。
- 连字符键名逐字建模，不要改写成驼峰。
- 空 map 的线格式看发射处：显式标为 map（`setArrayType(..., 'kvp'/'BCassoc')`、`META_TYPE => 'assoc'`）时序列化成 `{}`；未标注而直接透传的值与空数组一样是 `[]`，值联合需带上 `unknown[]`。
- 遗留 XML 的 `*` 内容键 → `'*'?: string`。

### 配置依赖

后端配置（`$wg*`）会改变响应形状、值域或必选性。统一按以下规则处理，不为每个字段各写一套（判据与实测见 `dev-docs/authoring.md` §3.9）：

- **门控键→可选**：只要配置项影响字段是否出现，就一律声明可选，不按默认值收紧。
- **配置直传对象→放宽空值**：`$config->get(...)` 的结果直接放入响应时，值类型写 `Record<…> | unknown[]`（判据同「fv2 线格式」的 map 标注）。
- **无条件写入→必选，逐层判断**：只看“直接写入该键的那段发射代码”，外层容器键的可选性不向下传播；合并视图（`ApiPage`/`ApiQueryResult`）的成员一律可选，但仅限其自身；其下属的具体子对象或行对象仍按无条件写入判为必选。仅 `*prop` 门控或数据存在性分支才降为可选。
- **配置枚举→开放联合**：`'核心默认值' | (string & {})`，核心值只用于 autocomplete 提示；跨扩展共用的提升为命名类型，并提供 `XxxExtension` 增广口。非配置枚举按「建模与断言」的规则确定开放还是封闭，不要一律开放（判据见 `dev-docs/authoring.md` §3.10）。
- **同族字段值域集中**：同一配置门控的字段（如 `watchlistexpiry`）共用一个类型，不在各模块各写一遍。
