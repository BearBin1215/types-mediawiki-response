# 开发笔记 / Authoring notes

> 给 agent 的**知识库**：环境与取证、建模规范、维护任务、踩坑。**AGENTS.md** 只留硬约束速查（祈使句）；**字段级事实**（某模块有哪些键、必选与否）归类型的 JSDoc 与 `tests/fixtures/`，本文只写**可复用的判断规则**与**踩坑成因**。通用祈使稳定后蒸馏进 AGENTS.md「编写规范」。

**收录边界（写之前先看这里）**

- 只收**跨模块可复用的判断规则**和**踩坑及成因**。字段事实归模块的 JSDoc 与 fixture，不写进本文。
- 不写会话流水：禁止"本批""本次"这类只有当前上下文才能理解的表述；也不维护覆盖清单（以 `src/` 与 README 为准）。发现错处直接改正原文，历史交给 git。
- 一次性操作步骤（容器安装、账号铸造、某模块的状态铺垫）写进对应脚本的注释，本文只留能指导下一次决策的部分。

---

## 1. 环境与取证

### 1.1 本地环境约定

正文只描述能力；容器名、端口、目录**都是作者机器的默认值，均可用环境变量覆盖**（见各脚本头注释），不是全项目契约。以官方 `mediawiki` Docker 镜像（Apache）为例。

| 约定项            | 默认值                                                                      | 覆盖方式                  |
| ----------------- | --------------------------------------------------------------------------- | ------------------------- |
| 基线 1.43 容器    | `mw-fixture`，端点 `localhost:8080`                                         | `MW_CONTAINER` / `MW_API` |
| 逐版本容器        | `mw143`、`mw146` 等                                                         | `MW146_CONTAINER`         |
| MySQL 逐版本舰队  | `mw139g`…`mw143g`（端口 8239+；装 GlobalBlocking，mw143g 另装 CentralAuth） | 自建                      |
| 临时 scratch 目录 | `.mw-scratch/`（已 gitignore）                                              | —                         |
| 本地源码镜像      | `mw-ref/` 下的 core 与扩展全量克隆、逐版本快照                              | 自定                      |

**扩展源码别只查源码镜像**：`mw-refs/extensions` 只检出一部分扩展（缺 Echo、DiscussionTools、VisualEditor、Linter、MobileFrontend），而基线容器 `mw-fixture` 的 `/var/www/html/extensions/<Ext>` 全都在，`docker exec mw-fixture sh -c 'grep -rn …'` 即可读；上游 GitHub 镜像还剪掉了些老分支（Echo 与 TimedMediaHandler 只留 REL1_43 / REL1_45 / REL1_46 / master）。「扩展不在本地检出」不构得上待核的理由——先探容器再定。

### 1.2 可移植替代（缺环境时怎么取证）

这套环境是**便利手段，不是入模门槛**。取证优先级：**本地可控实例实物 → 公共站实物 → 按 tag 的官方源码 + paraminfo → 手写 `satisfies` 样本**（降到哪一层就如实标证据级别，**不虚构没跑出来的响应**）。

- **取某版本源码**：读官方 `wikimedia/mediawiki`（或扩展仓库）对应 `REL1_xx` tag 的 blob / Gerrit，或 `releases.wikimedia.org` 的 tarball——判据与 `docker cp` 一致。
- **取读接口真实响应**：打公共站（版本通常更高，新键回基线源码复核）；`fetch-fixtures.ts` 的 `MW_API` / `ORG_API` 即走此路。
- **裁定版本边界**：起不了多版本实例时退到「git tag 考古 + 公共站现有 paraminfo」（见 §2.2 下限说明）。
- **只有**需登录 / 需权限的写响应、需造特定状态的读响应，公共站拿不到，才真正依赖可控实例（本地容器只是最省事形态，裸机 / CI / 他人实例皆可）。

### 1.3 agent 操作准则

- **先探测，别假设**：依赖环境的步骤前用一条命令确认就绪（`docker ps`、端点可达、`mw-ref` 拉过没、`.mw-scratch/` 可写），据此走本地或替代路径。
- **读源码前先问"拉过没有"**：需要某版本 PHP 源码定必选性 / 枚举时，先确认本地是否已有；没有就明确问用户拉哪份、能否联网，或改用可移植源。别臆造源码内容当作已读。
- **改动本地状态前先确认**：起 / 删容器、`docker exec` 装扩展、写 `LocalSettings.php`、跑 `update.php` / `install.php` / `createAndPromote.php`、`pnpm fetch:fixtures` 覆盖 `tests/fixtures/`、往 `.mw-scratch/` 写——这些不可逆或环以外的操作先征得同意并说明影响面；纯只读探测（`docker ps`、读文件、打公共站 GET）可直接做。
- **能力优先于具体命令**：把 `docker cp` / 端口 / 容器名先翻译成目标能力（"取 1.43 源码""拿一份需 sysop 的写响应"），再选当前环境够得着的最省事手段；够不着就回退或问用户。

---

## 2. 证据与审查

### 2.1 三重证据交叉

只靠 fixture 与 `ExtraKeys` 检不出两类问题：**声明了却从不返回的键**（臆造 / 改名 / 停于旧文档）与**任何样本都没触发过的条件字段**。成批核查用三重证据：

1. **paraminfo 当分母**：`action=paraminfo&modules=<模块>` 的 `parameters[].type` 给出该模块**全部**合法枚举值，`prefix` 给出参数前缀——"可能产出哪些字段"的权威清单。
2. **最大化探针**：把每个模块所有 `*prop=` 枚举值一次打开（含被标 `deprecated` 的值），逐标题请求，得到实测全集。本地站优先——公共站版本更高，新键要回基线复核。
3. **版本对齐的 PHP 源码**：`docker cp` 出 core `includes/Api/*.php` 与扩展 `Api*/*.php` 直接读（判据是 `$vals['x'] = …` / `addValue(..., 'x', ...)`；值类型看右侧表达式——`(bool)` → 真布尔、`= ''` → 空串、`count()`/`intval()` → 数字）。**这是唯一能裁定"声明了但样本里没有"的凭据。**

参数前缀与合法枚举值一律以 paraminfo 为准，别按字段名或旧文档猜。

**形状可能不在本模块**：`action=parse` 的 `prop=sections`/`prop=tocdata` 的 JSON 由 Parsoid 的 `TOCData` / `SectionMetadata` 产出（`docker cp <容器>:/var/www/html/vendor/wikimedia/parsoid/src/Core/<File>.php`），不在 core。判据同样是「字面量里无条件赋值的键」。

### 2.2 多版本实测（`@since` / `@deprecated` 的裁定手段）

paraminfo 与基线源码只能回答「1.43 有没有」；裁定「从哪个版本起有 / 弃用」要起多版本实例实测：

> **没有多版本实例条件时的下限**：逐版本差异靠「git 考古」（步骤 4：按 `REL1_xx` tag diff 参数定义与赋值点）定版本边界，再用各公共站现有的 paraminfo 抽查佐证——无需本地环境也能落 `@since` / `@deprecated`。

1. **起实例**：官方镜像 `mediawiki:1.39`–`1.46` 各一个（端口按版本映射，如 `-p 8139:80`…`-p 8146:80`）；**1.47 无正式版**，用 mediawiki.org（1.47-wmf）的 paraminfo 覆盖即可。
2. **统一播种**：同一脚本造页面 / 模板 / 分类 / 重定向 / 外链 / 删除的页与文件 / 封禁等，内容一致，字段差异才可归因于版本。
3. **探针与求差**：同一套「最大化参数」请求导出响应键全集、paraminfo 导出参数枚举，逐实例跑一遍后逐版本 diff。**写动作与需登录/需权限的读模块同样逐版本实测**：每个容器建 sysop+bureaucrat 账号、开 `$wgEnableUploads`、逐容器跑认证探针语料。
4. **git 考古补 1.39 之前**：按 tag `git show <tag>:<path>` 对比参数定义（`PARAM_DEPRECATED` / `EnumDef::PARAM_DEPRECATED_VALUES` 等），弃用版本以首个带该标记的 tag 为准。

判读纪律：单版本缺一个键不等于「该版本没有」，先手工复测排除偶发；公共站的枚举差异先查站点配置（mediawiki.org 装了大量扩展），再谈版本差异。

**逐版本的源码必须来自容器本身**：宿主的 `mw-ref/apidump/vNNN` 快照不保证新鲜（曾出现 v141–v145 三个目录里 `defines.php` 都写着 `1.43.9`）。要么 `docker cp` 容器内 `/var/www/html/includes`（**1.46 起 core API 源码从 `includes/api/` 迁至 `includes/Api/`**；宿主文件系统大小写不敏感时二者会冲突，故必须逐版本分开存放），要么用 `mw-ref` 的克隆按 tag 取；两者都要先读 `defines.php` 自验。

**镜像捆绑 ≠ 启用**：目录在 `extensions/` 下躺着但没有 `wfLoadExtension` 的，模块一律未注册。镜像没带的扩展（`mw-ref/ext-git` 的完整克隆里几乎每个扩展都有 REL1_39–REL1_46 八个分支）可 `git archive origin/REL1_xx | docker cp` 离线装进去，追加 `wfLoadExtension` 后**必须跑一次 `php maintenance/update.php`**——**扩展的表要等装载后才建**。真正拿不到的只有两类：上游已删分支的（如 Echo/Thanks 的 REL1_39–REL1_42）与 Wikimedia 内部件（GlobalUserInfo）。

### 2.3 反向审查：找漏标的必选字段

用「逐版本键集比对」的审计脚本换个分母即可：抽取器产出「可选字段清单」（排除合并视图与增广口），逐版本跑源码判定无条件写入，实证比对额外产出可选键的出现/缺席，取交集「**逐版本无条件写入 + 实测从不缺席 + 未被 `*prop` 门控**」。交集只是**候选**，必须逐个回读发射函数。三类假阳性固定出现：

- **同一数组混入别的行生产者**：`action=purge`/`import` 的 invalid 标题行、`action=edit` 的 `result:"Failure"` 分支、`meta=sitematrix` 的 `array_intersect_key`、`action=shortenurl` 的 QR 分支。
- **行级门控启发式过头**：一个 `if` 里连着写好几个键时会被当成「整行条件」而误判无条件（`general` 的 `favicon`/`imagewhitelistenabled`）；真正的判据是 §3.2 的「门控整行 vs 门控单个键」。
- **配置直传的 map**：SBOM `authors[]`（composer 路径原样透传，不保证 `name`）、`general.uploaddialog`。**反向陷阱**：`general.galleryoptions` 看着也是配置直传，实则 `SetupDynamicConfig.php` 在装载完 LocalSettings 后用 `$wgGalleryOptions += […]` 补齐全套默认键——站点写 `$wgGalleryOptions = []` 实测仍发满七个键。这类「setup 期回填的 map」成员是真必选，判据要看 `+=` / `??=` 回填点，而不是只看发射处的 `$config->get()`。
- **字面量自身的键集会随版本漂移**：某发射器在当前版本无条件写 N 个键，**不等于这 N 个键在 1.39–1.47 都有**——要逐版本比**发射函数的那段字面量**，而非只看「该版本有无条件写入点」。

两条必做的反验：**必选化要拿最小参数重跑 + 换一台配置不同的站点**（只靠最大化语料区分不了"core 无条件写"与"请求恰好把这些 prop 全开了"）；自写的逐版本存在性脚本要防**路径前缀不一致**（不同快照目录可能分别以 `v143/`、`v147/` 打头，拿基线路径去其余版本查同一键会造假警报）。

**批量定位手段**：grep `ApiQueryBase::addTitleInfo(` / `setContentValue(`（无条件写某键），命中点即候选，再逐个回读上下文判断是否在分支内。判据对 `prop=` 子项、`action=` 结果对象、扩展包行类型同样适用。

判定为真必选的就改类型并补断言；已核过属假阳性/刻意宽化的写进 §6，避免后续审查重复踩。

### 2.4 自动化审计门禁

- **`pnpm audit:literals`**：把每份 fixture 内联成 TS 字面量 `satisfies` 登记的声明类型——「三重证据」穷举校验的常驻化。不走 resolveJsonModule（避免拓宽），对象字面量的 excess property check 逐层抓「响应有而声明没有」的键。fixture 必须逐份在脚本 REGISTRY 登记目标类型，漏登记/登记失效即失败——登记表兼作「每份 fixture 证明什么」的索引。产物写 `.mw-scratch/`（gitignore，只校验不提交）。
- **`pnpm audit:paraminfo`**：把每个固定枚举 `*prop` 参数的值与全仓声明键对账；改名值（`ids`→`revid`/`rcid` 一类）在脚本 ALLOWLIST 带理由豁免，paraminfo 标记的弃用值跳过。
- **边界**：最大化探针、逐版本写入点分类器、必选性交叉审计依赖本地容器与逐版本源码，留在本地方法论，别排进 `pnpm check`。

---

## 3. 建模规范

### 3.1 合并模式（往响应哪个层级加）

- `prop=` → 往 `ApiPage` 加字段：标量直接加，集合先定义子项 interface 再加数组。
- `meta=` / `list=` → 往 `ApiQueryResult` 加顶层键。
- **框架级键**直接写核心：`normalized`/`pages` 在 `ApiQueryResult`，`continue`/`limits` 在 `ApiQueryResponse`，分页游标加到 `ApiQueryContinue`。
- **同族模块复用行类型**：判据是"同一个 PHP formatter/基类"，不是名字像。行类型放同源文件，其余文件 `import type` 后只写声明合并。但**同族的 `*prop` 扩展键要逐模块核对各自枚举**（`allredirects` 分支独有 `rd_fragment`/`rd_interwiki`），按"同族同形状"复用会漏列。反向的边界：同一数据的不同 prop 可能各有键名，不能共享——见 §3.7。
- 声明合并写 `declare module './index' { interface ApiPage { … } }`，路径是从当前文件看到的 `./index`；承载增强的文件必须是**模块**（含 `import`/`export`）。若只有增强而无导入，别补 `export {}`（`no-useless-empty-export` 会报错）——导出该模块的子项 interface 即可。
- 扩展点留可声明合并的空 interface，别用 `Record<string, unknown>` 封死。

### 3.2 可选性判据（两层，别混）

1. **合并视图（`ApiPage` / `ApiQueryResult`）的成员一律可选**，且不该改成必选——它按构造就是所有请求形状与页面状态的并集。`ApiPageIdentity` 的 `pageid`/`ns`/`title` 同理。
2. **单模块行类型（`list=`/`meta=` 的行、action 的模块对象）**：必选判据是**基线源码对该行无条件写入**（赋值不在任何 `isset($prop[…])` / `if ($fld_*)` / 数据存在性分支内），再叠加 1.39–1.47 实测恒定。只看「多份样本恒定」不够——每模块一份 fixture，这条规则几乎永不触发，会退化成一律可选。

判读源码的赋值形态：

- 无条件写 → 必选：`$vals = ['pageid' => …, 'ns' => …, 'title' => …]`、`ApiQueryBase::addTitleInfo($vals, $title)`（无条件写 `ns`+`title`）、`ApiResult::setContentValue($arr, 'key', …)`。
- `if ($fld_title) { addTitleInfo(…) }`、`if (isset($prop['size']))` → 保持可选。
- **区分「门控整行/整个字面量」与「门控单个键」**：包裹整行字面量的 `if` 只决定记录是否存在，不否定行内键的必选性（`if ($resultPageSet === null)`、`if (!isset($pageMap[…]))`、`if (isset($prop['thumbnail'])) { $vals['thumbnail'] = [source,width,height] }` → 三键仍必选）；只有 `isset($prop[…])` 直接包住单个键才降为可选。
- **`*prop` 参数门控的字段一律保持可选**（`alllinks` 族 `alprop`、`categorymembers` `cmprop`、`exturlusage` `euprop`、`logevents`、`blocks`、`users`、`watchlist`）——类型不编码请求形状。
- **写入点可能不在 API 模块文件里**：PHP 列表解构赋值（`list($r['added'], $r['removed']) = …`）、动态键（`addValue($path, $tag . 's', …)`）、非 `Api*` 协作者类（`EchoModelFormatter`、`CategoryList`）都是无条件写入，别因在 `Api*.php` 里没找到就判可选。
- **必选性必须用契约断言钉住**（`expectTypeOf<T>().toHaveProperty('x').toEqualTypeOf<…>()`）；`satisfies` 样本对可选字段同样通过，证明不了必选。整块键很多时改钉索引访问（`ApiX["k"]`）与 `expectTypeOf<OptionalKeys<T>>()` 二选一：**前者不受扩展包 `declare module` 注入的键影响**，后者会把它们全拉进来因而脆弱。

**`action=` 结果对象的判据**：结果对象多为「单个 `result`/`status` 哨兵 + 分支字段」。哨兵在 switch 之前无条件写入 → 必选；分支字段留在可选。整份结果由**单个数组字面量**构造的 → 字面量里的键全必选。`paction` 型分支（`action=visualeditor` 的 `parse`/`wikitext`/`metadata` 共用一份字面量载荷，`templatesused` 返回 HTML 字符串，`parsefragment` 返回 `{result, content}`）三者各一个响应类型，别用同一个。

**docstring 与类型互为校验**：JSDoc 里已有的「always present」「returned unconditionally」是作者侧断言；若对应类型还是可选，二者必有一错，回源码裁定。反过来，别用 JSDoc 复述必选性——无 `?` 即事实，只在兄弟字段被 `*prop` 门控时在**类型 docstring** 里点一次。

### 3.3 fv2 线格式补充（速查见 AGENTS「编写规范」）

- **数字可能以字符串返回**（跨站 id、数据库列直传的尺寸字段、游标内的片段），反过来 `list=search` 的 `sroffset`、`list=querypage` 的 `qpoffset` 是真数字 → `ApiQueryContinue` 放宽为 `string | number | undefined`。
- **混合键保留为带数字键的对象**（组集合是 `{"0":{…},"operand":"&"}`，`parse` 的 `limitreportdata` 每行是 `{"0":值,"1":限额,"name":…}`）→ 用带索引签名的 interface 容纳，并在 JSDoc 里说明各位含义。
- **`Flag` 还是 `boolean`** 逐模块判、别推而广之：revisions 的 `minor` 恒为布尔、`bot`/`anon` 是 `Flag`；recentchanges 全为真布尔。
- **fv2 不会自动把 `''` 转 `true`**：转换只发生在发射处登记进 `META_BC_BOOLS` 的键上（`ApiResult::META_BC_BOOLS`，core 标记键多数登记）。扩展绕开该机制直接 `addValue(…, '')` 时 fv2 下保持 `""`（CentralAuth 的 `list=globalallusers` 的 `existslocally`/`locked` 即如此，1.43 实测）——判据是发射点右侧表达式 + 是否登记，别只看 `= ''` 就写 `Flag`。
- **显式 `null` 在 fv2 下原样保留**（`addValue(…, null)` 不剥键）：`list=messagecollection` 的 `query.metadata.state`、`meta=checkuserformattedblockinfo` 的 `details`、`action=setglobalaccountstatus` 无 `reason` 时回 `"reason": null` 均为 1.43/1.46 实测。建模成 `T | null` 且键必选，别写成可选。
- **空 map 的线格式取决于发射处**：`ApiResult` 对显式标为 map 的字段（`setArrayType(..., 'kvp'/'BCassoc')`、`META_TYPE => 'assoc'`）把空 PHP 数组序列化成 `{}`；未标注的直传则与空数组一样是 `[]`。把来源配置置空的实测表见 §3.9。

### 3.4 页面状态（`query.pages` 的条目形状）

同一份响应可混入不同状态的条目（1.39–1.46 实测一致，与 `ApiPageSet::addMissingTitles`/`addPageById` 吻合）：

| 状态                | 触发                  | 字段                                                      |
| ------------------- | --------------------- | --------------------------------------------------------- |
| 存在                | 普通查询 / generator  | `pageid`、`ns`、`title` 齐全                              |
| missing（按标题查） | `titles=` 不存在的页  | `ns`、`title`、`missing`；**无 `pageid`**                 |
| missing（按 id 查） | `pageids=` 不存在的页 | `pageid`、`missing`；**无 `ns`/`title`**                  |
| invalid             | 非法标题              | `title`、`invalidreason`、`invalid`；**无 `ns`/`pageid`** |
| special             | 特殊页                | `ns`、`title`、`special`；**无 `pageid`**                 |

- `known` 恒与 `missing` 同现；`special` 也可与 `missing` 并存（未定义的特殊页）。这两点使完整判别联合的判别不干净，故**刻意不做**。
- prop 字段**无法**在所有状态上必选（`prop=info` 的字段在 invalid/special 上没有——源码本身无条件写入，是整条分支不产出）。
- 消费方视角：`ApiPageExisting` / `QueryPageExisting<K>` 收窄到「存在页」状态；`QueryPage<K>` 保持全可选（安全默认）。

### 3.5 响应信封与错误族

- 根级通用字段归 `ApiEnvelope`：`batchcomplete`、`servedby`、`curtimestamp`、`requestid`、`warnings`，及错误响应的 `error`/`errors`/`docref`。`continue`/`limits` 只属于 query/generator，放 `ApiQueryResponse`。`batchcomplete` 可与 `continue` 并存（只表示当前批完成，仍可能有后续）。
- **error/warnings 随 `errorformat` 分两族**：默认 `bc` → `error` 对象 + 模块键 `warnings` 对象；modern（plaintext/wikitext/html/raw/none）→ `errors`/`warnings` **数组** + 顶层 `docref`。`warnings` 建模为 `对象 | 数组` 联合，错误响应为 `ApiBcErrorResponse | ApiModernErrorResponse`。
- **有些失败是 in-band 而非顶层错误**（`createaccount` 回 `{status:"FAIL"}`、`emailuser` 回 `{result:"Failure",errors:[…]}`、`clientlogin` 的 `status` 联合）：纳入 `status`/`result` 联合。这类**消息字段随 `errorformat` 分两族，同一字段要写成 `ApiSpecMessage[] | ApiMessage[]`**：`bc` 走 `ApiErrorFormatter::arrayFromStatus` → `{message,params,code,type}`（`ApiSpecMessage`），modern 走 `formatMessageInternal` → `{code,text|html|key+params}`（`ApiMessage`）。硬失败多走顶层错误。
- in-band 消息的**三个例外**别套用上面的联合：① `prop=info` 的 `intestactionsdetail` 在 `bc` 下被 `ApiQueryInfo` 强制切到 `plaintext`，所以 `bc` 请求也产出 `{code,text}`（单独用 `ApiActionPermission` 建模）；② 走 `formatMessage`（而非 `arrayFromStatus`）的字段在 `bc` 下是 `{code,info}`（即 `ApiError` 的形状），modern 才是 `ApiMessage`，`watch.errors` 甚至把两族混在同一数组里；③ GlobalBlocking 的 `action=globalblock` 失败**与 `errorformat` 无关**，恒写在 root `error.globalblock`（`ApiGlobalBlockLegacyError`），既非 `ApiErrorResponse` 也非上述任一形状。
- `ApiXxxResponse` 只建模**成功**形状；错误归 `ApiErrorResponse`，要表达"可能出错"用 `ApiResponseWith`。

### 3.6 消费方视图

- `QueryPage<K>` 基于 `ApiPageIdentity` + `Pick`（纯新增、不影响模块合并），只收窄到**顶层 prop 键**这一层——`slots.main.content` 等子字段仍随子参数可选。
- `QueryPageExisting` / `InfoPageExisting` 把选中的恒有键收紧为必选；恒有性只在存在页投影上成立（invalid/special 条目不产出 prop 字段）。
- 续传游标集中在 `ApiQueryContinue`（单一登记表 + `string | number` 索引签名）：集中登记便于查阅，索引签名对未列出的模块前向兼容。

### 3.7 模块结构上的可复用判断

- **不要假设 `list=` 的结果一定在 `query` 下**：`list=watchlistraw` 写在根级，只请求它时响应**根本没有 `query` 键**。该键仍并进 `ApiQueryResponse` 供混用请求，`ApiWatchlistRawResponse` 保留为该场景的具名类型（形状与 `ApiQueryResponse` 相同）；`ApiQueryResponse.query` 本身按 §6 保持可选。
- **区分"prop 值"与"伴生键"**：有的输出键不属于任何 prop 枚举而是自动产出（`prop=modules` 附带 `modulescripts`/`modulestyles`；`prop=tocdata` 附带 `showtoc`）。把它们写进 `prop=` 会报 Unrecognized value。
- **参数互斥要写进 JSDoc**，只能从 `invalidparammix` 错误里学到：`*unique` 与 `*prop=ids`（alllinks 族）、`adrprefix` 与 `adruser`（alldeletedrevisions）、`inprop=preloadcontent|editintro` 要求查询只含单个页面 / 修订。
- **同一数据的两个 prop 可能有两套键名**，不能共享行类型：`prop=sections` 用小写 `toclevel`/`fromtitle`，`prop=tocdata` 用驼峰 `tocLevel`/`hLevel`/`fromTitle`。
- **`generator=` 不新增列表结果键**，只用 `prop=` 填充 `pages`；续传游标另起前缀（`generator=categorymembers` 用 `gcmcontinue`），与 list/prop 形态并排登记在 `ApiQueryContinue`。能否作 generator 的判据是源码 `extends ApiQueryGeneratorBase`（`list=allusers`、`list=logevents`、`prop=extlinks`/`iwlinks`/`langlinks` 不能，别臆造）。**generator 形态的参数默认值与注入时机不同于 list 形态**，别照搬 list 形态的静态默认值去推 generator 的输出。

### 3.8 弃用项

**建模 + `@deprecated` JSDoc，而不是略过。** 尾部 `//` 注释只对源文件读者可见；`@deprecated`（带"自哪个版本 + 用什么替代"）会直接变成删除线与悬浮提示。对类型包来说"该键不存在"比"该键存在但标了弃用"错得多——客户端仍在调这些接口。

弃用事实的三个来源（按优先级，别凭旧文档印象写版本号）：paraminfo 的 `deprecated` 字段 → 运行时 `warnings`（版本与替代项直接写进 JSDoc）→ 源码里的 `// Deprecated since …` 注释。"某值为弃用"不能推到整族。

- **弃用可能在输入值层而非输出字段层**：参数被新版拒绝但字段照常返回时，改 spec 的参数、不改类型；反之 paraminfo 没标弃用的也别自己标上。
- **别因"抓不到样本"就不建模，先想能不能铺垫**。
- 后版本才有的字段标 `@since MediaWiki X.Y`；版本事实走标签，叙述句不重复。
- **`@deprecated` 只表示「MediaWiki 弃用了它」**：仓库既有用法全是 `@deprecated since MediaWiki X.Y; <替代项>` 的形态。包自身的偏好（例如「别用某个跨模块共享别名」）不能借这个标签表达——typedoc 会把它渲染成服务端弃用，属误标；这类约束写进 AGENTS.md「编写规范」。

### 3.9 配置依赖与站点差异

同一模块在不同 `$wg*` 下会给出不同形状，类型不能只按基线站的默认值建模。统一口径见 AGENTS「编写规范 · 配置依赖」，本节记判据、成因与实测。

**四类影响、四种口径**（判据都在源码发射处，不在字段名）：

1. **门控键**：配置包住单个键 → 可选。`imagewhitelistenabled`/`externalimages` 由 `$wgAllowExternalImages`/`AllowExternalImagesFrom`/`EnableImageWhitelist` 决定（`ApiQuerySiteInfo::appendGeneralInfo`）；`watchlistlabels` 由 `$wgEnableWatchlistLabels`；`actionrestrictions` 由 `$wgEnablePartialActionBlocks`（1.39–1.44，1.45 起无条件）。
2. **配置直传对象**：值类型须放宽空值，判据是发射处有无显式 map 标注（§3.3）。
3. **配置枚举**：`$wgRestrictionLevels`/`$wgContentHandlers` 等决定取值集合 → 开放联合，核心默认值只作 autocomplete（判据与已核清单见 §3.10）。
4. **配置值**：`$wgShowHostnames` 决定 `dbrepllag[].host` 是空串还是主机名（键恒在、值变）→ 用值联合，不用可选。

**空 map 置空后的实测（判据见 §3.3）**：把来源配置置空，1.46 + `formatversion=2` 实测：

| 字段                     | 发射处                                           | 配置置空后          |
| ------------------------ | ------------------------------------------------ | ------------------- |
| `general.magiclinks`     | `appendGeneralInfo` 直传，无标注                 | `[]`                |
| `query.uploaddialog`     | `appendUploadDialog` 直传，无标注                | `[]`                |
| `general.galleryoptions` | 直传，但 `SetupDynamicConfig` 用 `+=` 回填默认键 | 至少 7 键（永不空） |
| `query.languagevariants` | `setArrayType(..., 'kvp', 'code')`               | `{}`                |
| `userinfo.ratelimits`    | 标为 map                                         | `{}`                |

**子对象必选性容易漏（不限 siteinfo）**：判据是“直接写该键的那段发射代码”，别因外层容器键可选（`ApiQueryResult.restrictions?`、`ApiQueryResult.userinfo?`）就把里层整片放宽。实测恒定的有 `restrictions.{types,levels,cascadinglevels,semiprotectedlevels}`、`rightsinfo.{url,text}`、`languages[].{code,bcp47,name}`、`autocreatetempuser.enabled`、`showhooks[].{name,subscribers}`（1.43 与 1.46），以及 `meta=userinfo` 的 `id`/`name`（`ApiQueryUserInfo.php:117-118` 无条件写）。

**同族字段的值域与必选性要一起核**：`watchlistexpiry` 有两条产出路径，判据是写入点用哪个返回值——

- `getWatchlistExpiry()` 返回 `?string`（ISO 时间戳或 `null`；无限期关注在 DB 里是 `null` 并被过滤）。直接赋值的 `action=block`（1.45+ 恒出现；1.39–1.44 仅当 `$wgWatchlistExpiry` 开且传了 `watchlistexpiry`）、`action=unblock`、`action=userrights` 值域是 `Timestamp | null`；`if` 过滤过 `null` 的 `action=edit` 是 `Timestamp`；`prop=info` 走 `WatchedItem::getExpiry(TS::ISO_8601)`，也是 `Timestamp`。
- `getExpiryFromParams()` 在 **1.45+** 恒返回 `ApiResult::formatExpiry(...)`（对 `null`/空串返回哨兵 `'infinity'`，恒真），故 `action=block` 的 `if ($watchlistExpiry)` 守卫在 1.45+ 永远通过 → 该键恒出现（未关注时为 `null`）；**1.39–1.44 该方法在配置关或未传参时返回 `null`**，守卫不通过、整键缺省（1.43 fixture 即如此）。别按“传了参数才有”建模。`action=watch` 的 `expiry` 用 `Expiry`（实测 `1 week` → ISO 时间戳、`infinite` → `'infinity'`）。

**只影响请求参数的配置别动类型**：`$wgMiserMode`、`$wgRateLimits` 之类只在 `getAllowedParams()` 里改参数可用性 / 帮助文本，响应形状不变（`$wgMiserMode` 本身只体现为 `general.misermode` 的值）。

### 3.10 开放联合 vs 封闭联合

字符串枚举先判它属于哪一类再动手。默认开放（`'known' | (string & {})`）会让「值集合写没写对」失去唯一的自动检查。

**判据只有一条：集合能否被「核心版本升级之外」的东西改变。**

| 情形                                    | 结论                              | 已核实例         |
| --------------------------------------- | --------------------------------- | ---------------- |
| 注册表 / 钩子 / 站点配置 / 外部规范决定 | **开放**，并在 JSDoc 里点名该机制 | 见 §6 的开放清单 |
| 核心发射代码硬编码、无钩子可改          | **封闭**，只列真实值              | 见 §6 的封闭清单 |

**开放的代价是实测的**（TS 7、`strict`）：`type Open = "Success" | (string & {})` 下，`x === "Succes"` **不报错**（封闭联合报 `TS2367`），`assertNever(x)` **报 `TS2345`**（封闭联合可穷尽）。即开放 = 放弃对枚举本身的检查；`tags.source` 的 `extension` 只能靠实测发现，正是这个原因。

**封闭的四条纪律**：

1. **回源码核实穷尽**：判据是发射处的字面量与分支（`$vals['x'] = …` / `addValue(…, 'x', …)` / `getAllowedParams()` 的 `PARAM_TYPE`），不是字段名。
2. **多版本取并集**：包覆盖 1.39–1.47，封闭必须列**所有支持版本出现过的值**，且源码要取自容器而非宿主快照（§2.2）——`tags.source` 就是只读快照会误删真实值的实例（见 §6）。
3. **连带改断言**：`toEqualTypeOf<"x" | (string & {})>` 一类断言要同步收窄，否则 `pnpm typecheck` 拦下。
4. **会撞上 `toExtend` 断言**：收窄后针对导入 fixture 的整型 `toExtend` 必然失败，修法见 §4.1「断言四段」第 3 条的收窄注意——别为此放弃封闭。

**开放的理由只能是机制**：`(string & {})` 尾巴必须说清值为什么会超出清单（注册表 / 钩子 / 站点配置 / 外部规范 / 原样透传的数据源），并把该机制登记进 §6 的开放清单。「for forward compatibility」不是机制——它什么也没说，却让开放显得有依据。

**改公开类型都属破坏性变更**：`src/common/` 经根 barrel 对外公开，删别名、把 `string` 收成字面量联合都会影响消费方编译，故归入 major。版本与发布由人处理，这里只记性质、不记流程——别把改公开导出当成小改动。

**共享类型本身没错，错在拿它替代逐点核对**：同一概念跨模块共用是对的（`WatchlistExpiry` 供 `block`/`unblock`/`userrights`；`action=edit` 的值域更窄，就地写 `Timestamp` 而不套用），AGENTS.md「配置依赖 · 同族字段值域集中」同样要求共用。反面教材是 `SuccessStatus` / `SuccessResult`：它们让 17 处字段的「开放」退化成别名默认，掩盖了其中多个其实是单值（`options`、`globalpreferences`、`globalpreferenceoverrides`、`changecontentmodel`、`changeauthenticationdata`、`removeauthenticationdata`、`massmessage`、`flaggedrevs` 的 `review.result`）。现已在各字段就地写联合，两个别名随之删除——它们没有消费方用例（响应类型库的消费方读响应、不定义响应形状），且「导出但禁止自用」自相矛盾。删除是破坏性变更（见上）。

---

## 4. 维护任务（How-to）

### 4.1 新增 / 扩展一个 query 子模块

1. 在 `scripts/fetch-fixtures.ts` 的 `SPECS` 加一条，`pnpm fetch:fixtures` 抓真实响应。选参数尽量把该模块字段一次抓全（如 `clprop=sortkey|timestamp|hidden`）；只想重抓某几条时传位置参数（`pnpm exec tsx scripts/fetch-fixtures.ts query/random`），避免全量刷新把别的 fixture 抖成噪音 diff。
2. 在 `src/core/query/<module>.ts` 手写类型，用声明合并并入共享结构（§3.1）；字段完备性按「三重证据交叉」（§2.1）核对。
3. 在 `src/core/query/index.ts` 加 `export * from './<module>'`——增强只有在文件进入编译图时才生效。
4. 在 `tests/core/query/<module>.test-d.ts` 写断言（见下），`pnpm check` 验证。

形状范例按需到 `src/core/query/` 找同形状的文件（`prop=` 加集合字段看 `categories.ts`、嵌套 slot 看 `revisions.ts`、`list=` 平铺看 `allpages.ts`、`meta=` 顶层键看 `tokens.ts`、响应在根级看 `watchlistraw.ts`、写动作看 `move.ts`）。

**断言四段**：

1. `export const sample = { … } satisfies ApiXxxResponse`（导出以避未用告警）：精确一致性，保留字面量、并查多余字段。
2. `expectTypeOf<T>().toHaveProperty('x').toEqualTypeOf<…>()`：钉住声明类型的关键字段（含必选性）。
3. `expectTypeOf(fixture.query.xxx).toExtend<unknown[]>()`：对导入的真 fixture 做拓宽容忍的结构校验（守 fv2 形状）。**目标别写成 `toExtend<ApiPage[]>`**：`resolveJsonModule` 把字面量拓宽（`"ltr"`→`string`），与封闭字面量联合天然不兼容，收窄后会必然失败；要覆盖整型就用 `Omit<ApiPage, "已封闭字段">`。这类失败会把整个目标类型标成 brand、指不到真正出问题的属性（字母序第一个属性最容易被误认）。
4. `expectTypeOf<ExtraKeys<typeof fixture.query.x, keyof T>>().toEqualTypeOf<never>()`：防遗漏。开放形状（带索引签名）不必查。

- **为何不直接 `fixture satisfies Type`**：`resolveJsonModule` 会把字面量拓宽（`true`→`boolean`、`"x"`→`string`），精确一致性只能交给手写 `satisfies` 样本。
- **断言默认查不出遗漏**：`satisfies` 允许来源多字段，样本又照类型写。两道兜底：① **paraminfo 当清单**，逐一对照该模块可能产生的字段；② **`ExtraKeys` 断言**对导入 fixture 断言「键 ⊆ 声明类型的键」。`ExtraKeys` 只覆盖 fixture 实际出现的键，且 `keyof (A | B)` 只得**公共键**，联合类型要按具体成员分别断言。

**抓取样本的取舍**：需要状态就造状态，铺垫全部写进抓取脚本保证可复现；每次必变的值（会话 token、CPU 时间）不入库；一份 fixture 覆盖多种形状；用前缀 / 过滤器锁定到脚本自建对象（防历史数据混入，注意过滤器可能与其它参数互斥）；端点各自声明（默认本地 1.43，依赖公共站内容的显式钉 `ORG_API`/`WIKIPEDIA_API` 并把字段形状回 1.43 源码复核）；**旧类型也要回核**，拿到新 fixture 顺手重核该模块既有声明。

**写接口 / 需权限响应**用本地 1.43 容器（无本地容器时任意可自控的同版本实例均可）。容器 bring-up、账号与 LocalSettings 开关集中在 `scripts/container/README.md`；脚本分工：`fetch-fixtures.ts`（匿名读）、`capture-write-fixtures.ts`（写动作与需登录/权限的读模块）、`capture-core-gaps.ts` / `capture-coverage-gaps.ts` / `capture-ext-gaps.ts`（补缺口，先写 `.mw-scratch/` 检视后提升），共用传输层 `scripts/capture-client.ts`。需登录/需权限的模块**没有跑不了这一说**，只有参数没喂对的失败。

### 4.2 加一个按需启用的扩展包（`src/extensions/`）

- ext 文件导出字段组 / 子项类型（如 `ApiPageFlagged`），并在文件尾部**自带 `declare module 'types-mediawiki-response'` 增广**（键名与落点收进包）；不进默认 barrel，经 `exports["./ext/*"]` 子路径发布，消费方一条 type-only import 激活。
- **两类形状**：`prop=`/`list=`/`meta=` 贡献**字段组**（并入 `ApiPage`/`ApiQueryResult`）；扩展的 **action** 返回**独立响应类型**（`ApiXxxResponse extends ApiEnvelope`），消费方直接 `import type` 使用、无需合并。
- 测试放 `tests/extensions/`，只断言字段组 / 响应 vs fixture（`satisfies` + `ExtraKeys`）；核心合并由 `scripts/check-ext-consumer.ts` 验证。扩展的 continue 游标不进核心 `ApiQueryContinue`（其索引签名已兜底）。
- **选型**：优先覆盖消费方真正用到的扩展。要知道"某扩展贡献了哪些 API 模块"别按名字猜：装载后 `action=paraminfo&modules=query+<名>` 的 `source` 字段是权威答案。

### 4.3 版本升级（接入新的 MediaWiki 版本）

1. **起新版本实例**，跑同一套最大化探针语料，与基线 diff 响应键全集（方法见 §2.2）。
2. **paraminfo 对账**：`pnpm fetch:paraminfo` 刷新 `tests/paraminfo/baseline.json`（模块清单从 src 树推导，扩展走脚本内精选表），再 `pnpm audit:paraminfo` 看有无新增 / 改名枚举。
3. **源码核对**：对 diff 出的新键，读新版本 `includes/Api/` 源码确认写入条件，按 §3.2 定必选性。
4. **落地**：新增键标 `@since MediaWiki X.Y`；弃用项标 `@deprecated`；改完跑 `pnpm check`。
5. **版本守卫**：默认端点的 spec 强制 `1.43` 前缀，远程 spec 用 `expectVersion` 显式 pin——防止静默抓到比基线新的 wiki。`fetch:fixtures --check` 只拉不写，拒绝意外 `error`/`warnings`/空载荷。

### 4.4 修复 BUG / 重核既有声明

- **冲突回源码，拿不准问用户**：docstring / 类型声明 / 旧文档与实测打架时回源码裁定（§3.2 的 docstring-类型互为校验）；无法自行裁定（缺环境 / 缺权限 / 形状存疑）就提选项让用户定，别默默选一个。
- **回核一片、就地纠错**：改一处顺手重核同模块既有声明；修复错误直接改原文，不写只有当前上下文能懂的会话流水。
- 已核过属假阳性或刻意宽化的结论写进 §6，避免重复踩。

---

## 5. 踩坑清单

**JSDoc 与文档站**（通用禁令见 AGENTS「编写规范」）

- **内联对象类型里别写 `{@link}`**：`X & { … }` 匿名类型的兄弟字段无法被 TSDoc 寻址，TypeDoc 报 "link cannot be resolved"。要么提成具名 interface 再链接，要么改成代码字体。（typedoc 0.28.20 实测：加 `validation: { invalidLink: true }` 对断链**不报警**，别指望它当门禁；断链目前只能靠人工核对产物。）
- **`{@link}` 按全项目符号名解析，不要求本文件 import**：未导入的跨文件引用（`options.ts` 声明注释里引 `ApiErrorResponse`/`ApiPage`）、跨扩展包（discussiontools 引 thanks 的 `ApiThankResult`）、同接口裸成员（`{@link cancreate}`）与成员路径（`{@link ApiMessage.params}`）实测都出链接。断链不报警也不留痕：未解析的 `{@link}` 渲染成裸名，与普通文本无法区分，`validation: { invalidLink: true }` 同样不报警（均 typedoc 0.28.20 实测）；核对链接只能看产物里目标名是否成了 `[名](路径)`。不可寻址的只有内联对象类型/匿名交集的兄弟字段（见上条）。另注意核心 barrel 各文件的文件头注释不进产物（typedoc 只把入口文件的注释当 module comment；扩展文件是独立入口，其文件头才渲染），核心文件模块 docstring 里的跨包名用代码字体是源码与消费方 IDE 悬浮的观感选择，与 TypeDoc 无关。
- **具名共享类型承载的语义不在字段处复述**：`WatchlistExpiry` 的 `null` 含义只写在类型上，`block`/`unblock`/`userrights` 的字段 JSDoc 不再重复；反之**内联联合**（`string[] | null`，如 `pagerestrictions`/`namespacerestrictions`）没有承载处，必须就地说明 `null` 的来历。同理别复述必选性（无 `?` 即事实）。字段 JSDoc 只留“该字段是什么”与类型表达不了的条件（`*prop`/请求参数门控）。
- **`src/` 的 JSDoc 不写来源**：面向消费方，只写「该字段是什么」与「什么会让它不止这些值」；`file:line` 依据归 §6，别搬进类型注释。
- 示例里的日期 / 时间戳用固定中性值（如 `2024-01-15` 一族），不用采集当周的日期。
- **首页悬浮演示的内容不是手写的**：`docs/scripts/generate-hero.ts` 构建时对展示代码跑真实编译器 quickinfo，从 `src/` 取签名与 JSDoc 注入入库的生成文件；改 `src/` 类型后 docs 构建会重算，snippet 与类型失配时构建直接失败，CI 用 `git diff --exit-code` 校验产物未过期。
- **push 自动部署暂缓**：仓库未公开，`docs.yml` 仅 `workflow_dispatch`。

**发布与产物解析**

- **ESM 声明 + 无扩展名相对 re-export = 静默丢导出**：包带 `"type": "module"` 时，`dist/*.d.ts` 在 `node16`/`nodenext` 下被当 ESM，而 emit 出的 `.d.ts` 都用无扩展名相对路径引用邻居，相对链静默失效（消费方开着 `skipLibCheck` 时连报错都没有）。**修法是去掉 `"type": "module"`**——纯类型包没有运行时 JS。
- **别改成往 `dist/` 塞 `{"type":"commonjs"}`**：会让仓库内 `check:ext` 全组失败。要改就改包身份，别往产物里加文件。
- `pnpm check:pack`（`build` + ATTW）兜底各 moduleResolution；注意 **`npm pack` / `pnpm pack` 只触发 `prepack` + `prepare`，门禁里必须显式先 build**。
- **TS 版本不是约束**（`src/` 未用新语法），要担心的是解析模式。

**消费方工具链**（examples/ 建成时实证；改示例或升级依赖前先核对这些前提）

- **pnpm 下 `@types/jquery` 必须显式声明**：types-mediawiki 的 `mw.Api` 声明引用全局 `JQuery` 命名空间，npm 平铺布局自动加载全部 `@types/*` 所以能过；pnpm 严格隔离不加载传递 `@types/*`，`JQuery.PromiseBase` 解析失败后 `skipLibCheck` 藏起 `.d.ts` 报错，消费方只看到丢光成员的 `AbortablePromise`（连 `.then` 都没有），极具迷惑性。
- **TS ≥ 7（tsgo）下扩展包的模块增广只对同文件引用到的类型可见**：`{} as ApiPage` 直访合并字段正常，但从 `ApiQueryResponse.query.pages` 属性链流出的 `ApiPage`、以及 `QueryPage<"globalusage">` 的 `keyof` 约束都看不到增广；经典 tsc 全项目生效。`check:ext` harness 只覆盖直接引用路径，链式路径未测——示例（web-ts）用本地 `const pages: ApiPage[]` 注解绕开。
- **types-mediawiki@2.1.0 的 Promise 类型是坏的**：其自带 jQuery 插件声明与现行 `@types/jquery` 泛型参数数冲突（TS2428），基类损坏连带 `AbortablePromise` 丢成员；示例钉 `^1.10.1`，上游修复后可重评升级。

**探针与完备性**

- **手工探针必须带模块前缀**：`prop=info` 的测试参数是 `intestactions`，写成 `testactions` 会被判 Unrecognized 并**静默返回一份没有该字段的响应**。逐模块看 paraminfo 的 `prefix`，参数名也别跨模块套（videoinfo 用 `viprop`）。
- **`*show` 不能全开**：`rcshow=minor|!minor` 会同时打开肯定值与否定值直接报错；**不设才是"不过滤"**。
- **带 `limit` 的不一定是分页量**：`ususerids`/`pageids` 这类多值参数也有 `limit`，按分页量填会 `invalidparammix`。只对名字以 `limit` 结尾的设值。
- **多值参数的分隔符是 `|`，不是逗号**。
- **本地探针必须显式 `formatversion=2`**：默认 fv1 会把真布尔序列化成 `""`、把 `false` 的键**整键剥掉**——不确认 fv2 就判形状，会把 `sitewide: false`/`cascade: false` 这类键误判成"字段缺失"或"形状不同"。

**扩展装载与本地容器**（下条以官方 Docker/Apache 镜像为例；裸机 / nginx 环境把「`apache2ctl -k graceful`」换成对应的重载 Web server / 清 OPCache + APCu 动作）

- **改完配置要 `apache2ctl -k graceful`**：APCu 缓存了扩展的类映射，只改 `LocalSettings.php` 会让请求拿到旧映射而 500（`Class ... not found`，而 CLI 下一切正常，极具迷惑性）。改 PHP 配置务必先 `php -l` 校验。
- **配置键先在扩展源码里核实再写**（判据是 `$this->getConfig()->get('…')`），凭印象会写出不存在的键并静默无效；`$wgCaptchaClass` 之类的配置要写 FQCN。
- **配置名有版本有效期**：写进 JSDoc 的 `$wg…` 会随上游删除而变成过期断言。`$wgEnablePartialActionBlocks` 就是 1.39–1.44 有、1.45 起没了（部分封禁转为无条件），逐版本核存在性用本地镜像只读跑：`docker run --rm --entrypoint sh mediawiki:1.45 -c 'grep -rl <Name> /var/www/html/includes | wc -l'`。
- **本地 `mw-refs` 快照会落后于上游**（同 §2.2 的容器规则，此处针对配置键）：某键在本地全仓 grep 不到不等于不存在（`$wgCheckUserDisableCheckUserAPI` 本地那份就查不到，而 REL1_45/1_46/master 三支都有、`extension.json` 默认 `true`）。下"配置不存在"的结论前先拿 `raw.githubusercontent.com/…/<branch>/` 的对应文件对表。
- **改 `LocalSettings.php` 后别只 `graceful`**：官方镜像 `opcache.revalidate_freq=60`，60 秒内仍读旧编译的配置文件，症状是"配置写了却没生效"。要么 `apache2ctl -k restart`，要么**同时改一个可见值（如 `$wgSitename`）当对照**，先证明写入通路正常，再判读被检配置的行为。
- **有的模块默认关闭**：`action=echocreateevent` 需 `$wgEchoEnableApiEvents`；`list=checkuser` 自 1.45 起默认被 `$wgCheckUserDisableCheckUserAPI` 关掉；Linter 需授 `linter` 权限 + `$wgParsoidSettings['linting'] = true`。
- **写操作会改状态，探针顺序要讲究**：`echomarkread`/`echomarkseen`/`echomute` 必须排在读列表之后；有的探针必须匿名（titleblacklist——sysop 有 `tboverride`，一律回 `ok`）。
- **追加 LocalSettings 片段的工具必须带尾部换行**，否则下一个片段与上一行粘连，注释符吃掉后续语句、症状漂移到别处（表现为「扩展装了但模块未注册」）。判重靠标记注释，删除块时按「本标记 → 下一个标记」区间删。
- **git clone 来的扩展要自己装 composer 依赖**，装进扩展内 vendor 后看 extension.json 是否声明 `loadComposerAutoloader`——没有就手工 `require_once` 扩展内 `vendor/autoload.php`。
- **Windows 机器上 `git archive` 出的扩展 shell 脚本带 CRLF**，容器内执行报 `set: Illegal option -`——装载后对 `scripts/*.sh` 跑 `sed -i 's/\r$//'`。
- **`$wgMainCacheType = CACHE_ACCEL` 会毁掉跨请求的缓存失效验证**：mod_php 下每个 Apache 子进程一段独立 APCu，`apcu_clear_cache()` 只清当前子进程——CLI `eval.php` 里 `invalidateCache()` 看似成功、web 侧仍命中陈旧负面条目（CentralAuth 全局账号 CLI `exists()` 为 true、API 侧为 false 的怪象即由此来）。抓取容器一律改 `CACHE_DB`（objectcache 表，跨进程共享）。要造 `action=createlocalaccount` 这类「先有全局账号、后建本地账号」的样本，全局账号必须**从未有过本地行**（直接 SQL 插 `globaluser` 或删本地行都会留负面缓存）；`User::getId()` 对不存在的本地用户会把后续 `getName()` 变成 `'Unknown user'`（1.43 实测），任何依赖用户名的后续建模都受影响。
- **Translate 的 TM 取证只能用 MySQL 容器**：`DatabaseTtmServer` 的查询含 `MATCH … AGAINST` 全文条件，SQLite 直接 `DBQueryError`；MyISAM 全文索引在事务化写入后会失同步（行在、MATCH 不中），`REPAIR TABLE translate_tmf QUICK` 重建；MyISAM 自然语言模式有「词出现在 ≥50% 行中即视为停用词」阈值且停用词表内置（`welcome` 即在其中），样本行数太少会匹配不到——多播几行再试。TM 行不随标记页面即时落库，抓 `ttmserver` 前先跑 job 队列。
- **`run.php runJobs --wait` 会挂在统计重建类 job 上**（`RebuildMessageGroupStatsJob` 自续期），用 `--maxjobs N` 分批清。`meta=messagegroupstats` / `meta=languagestats` 在统计缓存未填时只回 `continue`（`mgsoffset`/`lsoffset`）不出行——播种翻译后必须先清 job 再抓。

**登录与写接口**（涉及容器 IP 分桶 / `docker exec` / `/tmp` 路径的按自己环境对应调整）

- **LoginThrottle 会伪装成"密码错误"**：尝试超阈值后，`action=login` 对**正确密码**也回 `Failed`。别改密码或等冷却——直接 `createAndPromote.php` 铸新 sysop（走 maintenance，不计入 API 节流）换用。它按**源 IP** 分桶：容器内反复调试失败会把容器 IP 的桶打满，绕法是从宿主机直连映射端口（不同源 IP，独立桶）。也别拿 `$wgMainCacheType = CACHE_NONE` 去关节流——它会破坏会话持久化。
- **令牌类型别想当然**：`userrights` 要 `type=userrights` 令牌（用 csrf 得 `badtoken`）；`patrol` 同理要 `type=patrol`；AuthManager 类 action 的请求参数带模块前缀（`createtoken`/`linktoken`…），但 `createaccount` 的字段却不带前缀 + 必需的 `createreturnurl`。
- **造 logevents 样本事件的几个坑**：建页的 RC 行 `type` 是 `new` 不是 `edit`，找 `rcid` 别按 edit 过滤；partial block（`partial=1` + `pagerestrictions`）必须 `allowusertalk=1`，否则 `ipb-prevent-user-talk-edit`；`revisiondelete` 需要 `deleterevision` 权限，官方镜像默认 sysop 没有——往 LocalSettings 追加 `$wgGroupPermissions["sysop"]["deleterevision"] = true`（注意下条的 opcache 延迟，追加后隔一个请求再验）；`$wgEnableUploads` 默认关，upload 样本走公共站。
- **curl 的 `-d` 与 `-F` 不能混用**（exit 2）：multipart 上传里 `format`/`formatversion` 也要走 `-F`；csrf token 尾部带 `+\`，不能直接写进 `-F "name=value"`，要用 `-F "token=</tmp/ct.txt"` 从文件取值。
- **`action=delete` 的参数是单数 `title`**（`action=query` 系才是复数 `titles`）；文件元数据（EXIF/尺寸）在**上传时提取一次**，重抓要先删文件再传，`ignorewarnings=1` 免撞同名警告。

**日志行探针**（logparams 键矩阵的取证手段）

- **「某版本 formatter 对某行输出什么」用探针行直接钉**：造不出真实操作时（无 UI/API 路径，如 `merge/merge-into`），`echo '<单行 PHP>' | docker exec -i <容器> php /var/www/html/maintenance/eval.php` 插一条 `ManualLogEntry`（subtype/参数随意），再查 API 看该版本 formatter 的归一化输出——merge-into 的 `mergestart` 被上游吞掉就是插行实测钉死的。三个坑：eval.php 逐行 eval，**多行数组字面量立即 ParseError**（压成单行）；**1.46 起无全局 `Title` 别名**（要 `use MediaWiki\Title\Title;`）；`User::newSystemUser()` 免 createAndPromote。探针行持久在库里，记下 logid 便于清理。
- **公共站老行是现成的 legacy 语料**：formatter 的遗留行归一化（静态映射表、`isLegacy` 位移）本地播种难覆盖，用 `lestart`/`leend` 往 2004–2008 打公共站（ORG/enwiki）直接验证——move 2006 行归一成 `target_ns`/`target_title`、legacy newusers 行泄漏数字键 `{"0":"24409"}`、block 行带 legacy flag `autoblock`，都是这么抓到的。低频值要大样本（`lelimit=500` 跨多年逐段翻）。

---

## 6. 已知结论与开放问题

### 勿再当缺陷重查（均为多版本实测 / 源码核对过的结论）

- 合并视图成员、`*prop` 门控字段、以及 `action=import`/`imagerotate`/`purge`/`setnotificationtimestamp`/`watch` 混入的 invalid/missing 条目——保持可选是有意为之（`getInvalidTitlesAndRevisions()` 与 setnotificationtimestamp 直接取出的页面集条目都没有 `ns`/`title` 身份三件套：`{pageid,missing}`、`{revid,missing}`、`{title,invalidreason}`；watch 的 page set 未包含 `missingTitles`，故其条目没有 `known`）。
- `action=discussiontoolsfindcomment` 的根键在无匹配时**整键缺席**（`addValue` 只在遍历命中的循环里），类型按可选建模；不要因 fixture 有键改回必选。
- `ApiQueryResponse.query` 保持**可选**：`query` 由写入方按需创建，`generator=` 零产出、`continue: "-||"`（generator 已完成，`ApiQuery::execute()` 走 `executeDryRun()`，`outputGeneralPageInfo()` 不执行）、只请求 `list=watchlistraw`、以及不带模块的 `action=query` 都只返回 `batchcomplete`（1.43.11 本地实例实测 + 1.47-wmf 复核；源码里 `outputGeneralPageInfo()` 的每个 `query.*` 写入都在非空分支内）。确定有结果的场景用 `ApiQueryResponseWithResult`；`list=`/`meta=` 模块空结果也会写自己的键（`query.backlinks: []`），不要据此认为 `query` 必选。
- 刻意保持宽化的两处：`globaluserinfo` 的 `unattached[].editcount` 保持 `number`（emitter 未 `intval()`，见到实物再收窄）；`parse` 的 `extensionData` 按 ParserCache 测试数据近似为 `Record<string, unknown> | unknown[]`。
- 版本边界结论已在类型里标 `@since`，不要改回必选：`prop=tocdata` 仅 1.43+、`parse.sections[].linkAnchor` 1.40+、`action=userrights` 的 `watchuser` 1.41 起才回显、`action=visualeditor` 的 `wouldautocreate` 1.41+。
- 扩展包版本边界（回 REL 分支 / git 核实，勿再挂错版本）：`list=globalusers` = **1.47**（仅 master，REL1_45/46 无 `ApiQueryGlobalUsers.php`；CentralAuth master 的 extension.json 要求 MW>=1.47，即 1.47 开发线）；`meta=checkuserformattedblockinfo` = **1.44**（REL1_43 无 / REL1_44 有 `ApiQueryFormattedBlockInfo.php`）；`action=createlocalaccount` = **1.36**（REL1_35 无 / REL1_36 有）。类型跨版本漂移：`list=wikisets` 的 `id` **≤1.45 为字符串、1.46 起为数字**（`WikiSet::newFromRow` 从 REL1_46 起把 `ws_id` 走 `intval()`，此前直传 DB 字符串列；master 同样 `intval`）——单版本 fixture 检不出，取并集 `string | number`。弃用项：`list=messagecollection` 的 `mcprop=revision` BC 字段于 **1.44 移除**（commit `7fc263bff`，正文 “Deprecated back in 2013: I1a12ddc…”，进 REL1_44+），旧 JSDoc 误标 “@deprecated since 1.41” 已改；`meta=messagegroupstats` 的 `code` 是 2012 年随 `language` 引入的 `// For BC` 键、至今仍发射（非 1.41 弃用，已去掉 1.41）。
- `list=wikisets` 的 `wikisincluded`/`wikisnotincluded` 由 `wsprop` 门控、命中即**无条件写入**（源码里的 `count()` 只决定是否 `setIndexedTagName`，不决定键写入），空集是 `[]` 而非缺省——勿再写“absent when the list is empty”。
- CentralAuth `action=deleteglobalaccount` 的“无此全局用户”走 `dieWithError` → **标准** `ApiErrorResponse`（其 `deleteglobalaccount-error.json` 即 `{error:{code,info,docref}}`），仅 `adminDelete()` 那步失败才 in-band 根 `error`；勿再按“deleteglobalaccount 只 in-band、绝不标准错误”处理（`createlocalaccount` 才只走 in-band 的 status 失败）。
- `action=ulslocalization` 的 `@metadata` 实测只有 `authors` / `message-documentation`：`author`/`last-updated`/`locale` 在 ULS 全部 i18n JSON 里 0 命中，已从 `ApiUlsLocalizationMetadata` 删除（勿再按通用 LocalisationCache 惯例补回）。
- `action=ttmserver` 的 `quality` 是 `1 - dist*0.9/len` 的 0–1 浮点（1 为完全匹配，非百分数）；`location` 经 `expandLocation()` = `Title->getCanonicalURL()` 展开为规范 URL（`tms_context+'/'+lang` 只是展开前的内部值）；后端 `DatabaseTtmServer` 行里有 `wiki`，但 API `unset($sug['wiki'])` 后才发射，故响应无 `wiki`（勿臆造该字段）。

### 配置依赖（已实测，勿再按“可能缺失”处理）

- `meta=siteinfo` 子组里 `restrictions`（四键）、`rightsinfo`（两键）、`languages[]`（三键）、`autocreatetempuser.enabled`、`showhooks[]`（两键）在 1.43 与 1.46 恒在；`meta=userinfo` 的 `id`/`name` 无条件写入——均按必选处理。
- `general.magiclinks`、`query.uploaddialog` 是未标注 map 的直传，站点置空时回 `[]`；`general.galleryoptions` 被 `SetupDynamicConfig` 用 `+=` 回填，永不空（实测表见 §3.9）。
- `watchlistexpiry` 值域恒为 `Timestamp | null`（直接赋值处）或 `Timestamp`（过滤 `null` 处），不含 `infinity`（判据见 §3.9）。
- `action=block` 的 `actionrestrictions`（1.45+ 恒出现，值 `string[] | null`）与 `additionalBlocksStatuses`（1.46+ 恒出现）在对应版本无条件写入；`watchlistexpiry` 自 **1.45** 起恒出现（值 `Timestamp | null`），1.39–1.44 仅当 `$wgWatchlistExpiry` 开且传了 `watchlistexpiry`（1.43 fixture 无此键）。成因是 `getExpiryFromParams()` 1.45+ 恒返回哨兵 `'infinity'`（恒真），此前返回 `null`。`actionrestrictions` 仅 1.39–1.44 受 `$wgEnablePartialActionBlocks` 门控。

### 扩展包 map 字段（已核，勿再按“空数组”重查）

`src/extensions/` 里值类型为 `Record<...>` 的字段均已确认安全：Babel（`META_TYPE => 'assoc'`；实测无框用户 `{}`、`{{#babel:en-1|de-2}}` → `{de:"2",en:"1"}`）、TemplateData `pages`（`addValue(...,(object)[])` + `setArrayType('kvp','id')`；实测 `{}`）、Linter `totals`（`setArrayType('assoc')`；实测 21 类目齐全）、DiscussionTools `subscriptions`（`addArrayType('kvp','name')`；实测 `{}`）、VisualEditor `editcheckreferenceurl`（恒 1 键 `[$url => …]`）、Echo `seenTime`（`sections` 参数有非空默认值；实测平铺为 map、分组为每节时间戳）、Wikibase `ApiEntityUsageMap`（`setArrayType('kvp','id')` 且 `if ($entry)` 非空才 flush，空时整键缺省而非 `[]`）。**例外**：VisualEditor `checkboxesDef`/`checkboxesMessages` 无 map 标注——匿名请求实测为 `[]`、登录态为对象，故值联合已带 `unknown[]`。

### 开放联合 vs 封闭联合（已核，勿再一律开放）

判据、代价与纪律见 §3.10。**已核「必须开放」**（机制已核实，JSDoc 已点名）：

| 字段                                  | 机制                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ContentModel`                        | `$wgContentHandlers` + `extension.json` 的 `ContentHandlers` + `GetContentModels` 钩子                                                                                                                                                                                              |
| `ContentFormat`                       | `IContentHandlerFactory::getAllContentFormats()`                                                                                                                                                                                                                                    |
| `ProtectedTitleLevel`                 | `$wgRestrictionLevels`                                                                                                                                                                                                                                                              |
| `ApiSiteExtension.type`               | 无任何校验：`extension.json` 的 `type` 原样进响应（schema 只给 `examples`、无 `enum`）、`$wgExtensionCredits` 直传、`ExtensionTypes` 钩子可再加名。核心只是给部分名字配了显示标签，其中 `editor` 本就在列（CodeEditor / WikiEditor / VisualEditor 用它），`wikifamily` 自 1.47 才有 |
| `imagerepository`                     | `$img->getRepoName()`，是仓库名而非固定两值                                                                                                                                                                                                                                         |
| `RecentChangeType`                    | `RecentChange::getChangeTypes()`                                                                                                                                                                                                                                                    |
| `authmanagerinfo.requests[].required` | 扩展自定义 request                                                                                                                                                                                                                                                                  |
| `clientlogin.status`                  | 扩展自定义 provider                                                                                                                                                                                                                                                                 |
| `validatepassword.validity`           | `ApiValidatePassword` 钩子可改写 `$r['validity']`                                                                                                                                                                                                                                   |
| TMH 轨道 `kind`                       | 镜像自外部文件仓库时原样透传                                                                                                                                                                                                                                                        |

**已核「封闭」**（依据为发射处穷尽，跨 1.39–1.47 取并集；逐版本行情的记在对应依据里）：

| 字段                                                                                                                                                                                                                   | 值                                                                                                                         | 依据                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prop=info` 的 `pagelanguagedir`、`meta=languageinfo` 的 `dir`、`meta=sitematrix` 的 `dir`、TMH 轨道 `dir`                                                                                                             | `ltr` \| `rtl`                                                                                                             | 四处均取自 `Language::getDir()`，实现是 `return $this->isRTL() ? 'rtl' : 'ltr';`，core 无任何 dir 钩子。容器实测 1.39 / 1.43 / 1.46 / wmf22 一致，SiteMatrix 与 TMH 另取 REL1_39–REL1_46 + master 分支核。TMH 的 `dir` 与 `kind` 同走远端原样透传却一个封闭一个开放：远端也是 MediaWiki，`dir` 终归 `getDir()`，而 `kind` 是自由数据                                                                                                                                   |
| `checktoken.result`                                                                                                                                                                                                    | `valid` \| `expired` \| `invalid`                                                                                          | `ApiCheckToken` 三分支，无钩子                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `cmtype` / `gcmtype`                                                                                                                                                                                                   | `page` \| `subcat` \| `file`                                                                                               | `ApiQueryCategoryMembers` 的 `PARAM_TYPE`，源自 `categorylinks.cl_type` 枚举；写入侧 `NamespaceInfo::getCategoryLinkType()` 是闭集三元。注意 `cmsort=timestamp` 时不过滤类型、直接回显列值，Postgres/SQLite 该列无 `enum` 约束——但可写值仍由该三元决定                                                                                                                                                                                                                 |
| `managetags.operation`                                                                                                                                                                                                 | `create` \| `delete` \| `activate` \| `deactivate`                                                                         | `ApiManageTags` 的 `PARAM_TYPE`，回显请求值；分发 `switch` 带 `default => throw UnexpectedValueException`，钩子放宽参数也发不出第五值                                                                                                                                                                                                                                                                                                                                  |
| `setglobalaccountstatus.hidden`                                                                                                                                                                                        | `""` \| `lists` \| `suppressed`                                                                                            | `ApiSetGlobalAccountStatus` 的 `HIDDEN_LEVEL_MAPPING_REVERSE` 硬编码三值（`''`/`lists`/`suppressed` 对应 `HIDDEN_LEVEL_NONE/LISTS/SUPPRESSED`），无钩子可改；发射值是 `getHiddenLevelInt()` 反查，成功/失败分支同走该映射。CentralAuth REL1_39–1.47 一致                                                                                                                                                                                                               |
| `tags.source`                                                                                                                                                                                                          | `software` \| `extension` \| `manual`                                                                                      | 逐版本发射字面量：1.39–1.41 只有 `extension` + `manual`（`software` 自 1.42 起，此前源码带 `@TODO: Can we change this to 'software'?`）、1.42–1.46 三值同发、**1.47(wmf22) 已删 `extension`**——取并集才是不变的清单。`extension` 是 `software` 的向后兼容项（`@TODO: remove backwards compatibility entry`，计划移除而非正式弃用，只读宿主快照会误删）。1.43.9 实测回 `["software","extension"]`；无来源的标签回 `[]`（发射处先置 `$tag['source'] = []`，无 map 标注） |
| `options`、`globalpreferences`、`globalpreferenceoverrides`、`changecontentmodel.result`、`changeauthenticationdata.status`、`removeauthenticationdata.status`、`massmessage.result`、`flaggedrevs` 的 `review.result` | 单值（`success` 或 `Success`）                                                                                             | 各自发射处只有一条字面量分支，失败一律走顶层错误。`globalpreferences` / `globalpreferenceoverrides` 无自己的发射点，继承 core `ApiOptionsBase` 的 `addValue( null, getModuleName(), 'success' )`                                                                                                                                                                                                                                                                       |
| Echo 的 `echomarkread.result`、`echomarkseen.result`、`echomute`、`echocreateevent.result`、`echoarticlereminder.result`                                                                                               | 单值 `success`                                                                                                             | 各模块一处字面量，失败一律 `dieWithError`；跨站失败落在 `errors[wiki]`，不改 `result`                                                                                                                                                                                                                                                                                                                                                                                  |
| Echo 的 `echopushsubscriptions` `create.result` / `delete.result`                                                                                                                                                      | 单值 `Success`（首字母大写）                                                                                               | `ApiEchoPushSubscriptions` 一处字面量，经 `addValue( null, getModuleName(), … )` 平铺成根级 `create` / `delete`                                                                                                                                                                                                                                                                                                                                                        |
| `visualeditor.result`（`paction=parsefragment`）                                                                                                                                                                       | 单值 `success`                                                                                                             | 该分支唯一发射；缺 `wikitext` 走 `dieWithError`；`paction` 本身是闭集五值，各分支各有 `$result`。1.43 / REL1_46 / master 同形，只读探针实测 `{"result":"success"}`                                                                                                                                                                                                                                                                                                     |
| `ApiVisualEditorPageFrame.result`、`discussiontoolsedit.result`                                                                                                                                                        | `success` \| `error`                                                                                                       | `ApiVisualEditorEdit` 只有这两条（docblock 提到的 `nochanges` 全仓无发射点，属过时注释）；DiscussionTools 把 `visualeditoredit` 的载荷整份拷贝后原样发射，值域继承之                                                                                                                                                                                                                                                                                                   |
| `editmassmessagelist.result`                                                                                                                                                                                           | `Success` \| `Done`                                                                                                        | `ApiEditMassMessageList` 四处赋值：一处 `Success` + 三处 `Done`，REL1_39–REL1_46 + master 同形，无变量来源                                                                                                                                                                                                                                                                                                                                                             |
| `ApiLogEventParams.flags`（block 行）                                                                                                                                                                                  | `anononly` \| `nocreate` \| `noautoblock` \| `noemail` \| `nousertalk` \| `hiddenname` \| `autoblock` \| `angry-autoblock` | `BlockUser::blockLogFlags()` 硬编码六值，无钩子。遗留行值分两档证据：`autoblock` 在 mediawiki.org（1.47-wmf）2007 年真实行实测出现（无对应显示消息，formatter 裸串 fallback）；`angry-autoblock` 仅显示消息背书（`block-log-flags-angry-autoblock` 仍在 i18n），约 2800 行 2004–2016 探针未观测到行值。formatter 把标量/数组统一成数组，`[]` 表示无标记                                                                                                                |
| `ApiGlobalBlock.localstatus`                                                                                                                                                                                           | `enabled` \| `disabled`                                                                                                    | GlobalBlocking REL1_47 的 `ApiQueryGlobalBlocks` 仅在请求 `bgprop=localstatus` 时写入；值由 `getLocallyDisabledGlobalBlockIds()` 的布尔结果二选一产生                                                                                                                                                                                                                                                                                                                  |
| `ApiGlobalRenameRequest.status` / `type`                                                                                                                                                                               | `pending` \| `approved` \| `rejected`；`rename` \| `vanish`                                                                | CentralAuth REL1_47 的 `GlobalRenameRequest` 定义 status 的三个常量；`ApiQueryGlobalRenameQueue` 的 `type` 输出仅在 vanish 与 rename 两个值间选择                                                                                                                                                                                                                                                                                                                      |
| VisualEditor `checkboxesDef.align` / `allowReordering`                                                                                                                                                                 | `top`；`false`                                                                                                             | WatchlistLabels 提供的 widget 定义固定输出 `align: top` 与 `allowReordering: false`                                                                                                                                                                                                                                                                                                                                                                                    |
| `ApiLogEventParams.type`（revdel 行）                                                                                                                                                                                  | `revision` \| `archive` \| `oldimage` \| `filearchive` \| `logging`                                                        | `RevisionDeleter` 的目标类型闭集（`DeleteLogFormatter::getMessageParameters` 的 `in_array` 白名单同列）；`…/event` 行由 `DeleteLogFormatter::getParametersForApi` unshift `'logging'` 而来                                                                                                                                                                                                                                                                             |

**证据级别 / 待办**：

- **推断而非实测的下限**：Echo 只读到 REL1_43–master（上游无 REL1_39–1_42 分支），1.39–1.42 的封闭由「字面量 1.43→master 恒定」推断；TimedMediaHandler 轨道 `dir` 同样缺 1.39–1.42 与 1.44。结论沿用，被追问下限时要如实说是推断。
- **已定档但措辞过时**：`query/recentchanges.ts:13` 仍写「for forward compatibility」，机制其实已登记（`RecentChange::getChangeTypes()`），只需改写。
- **未分类的开放联合**（既没登记机制，也可能本可封闭）：`query/users.ts:158`、`revisiondelete.ts:19`、`tag.ts:30`、`envelope/index.ts:133`、`extensions/description.ts:16`、`spamblacklist.ts:22`、`titleblacklist.ts:22`，以及只写「Open union.」的 `common/index.ts:62`、`core/edit.ts:22`/`:90`、`query/mystashedfiles.ts:20`、`core/stashedit.ts:20`、`query/siteinfo.ts:828`。按 §3.10「开放的理由只能是机制」逐处定档：能点名机制的补进上面清单，发射处穷尽的封闭。

### logparams 键矩阵（`ApiLogEventParams`，三模块共享）

`logevents.params`、`recentchanges.logparams`、`watchlist.logparams` 走同一条 `LogFormatter::formatParametersForApi()` 路径（1.39–1.47 源码一致），一份建模三处复用。键由各 log action 的发射代码决定，formatter 负责归一化（`N::name` → 裸键、`title:` → `<name>_ns`/`<name>_title` 对、`timestamp:` → ISO 8601、`bool:`/`number:` → 真布尔/数字、`array:`/`assoc:` → 数组/对象）。逐 action 的发射点与转换（1.39–1.47 核对，勿再重查）：

- **block**：`BlockUser::constructLogParams`（`5::duration`/`6::flags`/`sitewide`/`restrictions`）+ `BlockLogFormatter`（flags 归一数组、expiry 转 ISO；`blockId`/`duration-l10n` 1.44+）。
- **move**：`MovePage`（`4::target`/`5::noredir`）+ `MoveLogFormatter`（→ `target_ns`/`target_title`/`suppressredirect`）。
- **protect**：`ProtectionForm`/`Article::protect`（`4::description`/`5:bool:cascade`/`details`）+ `ProtectLogFormatter`（details 强制数组、expiry 转 ISO/`'infinite'`；`move_prot` 的 `4::oldtitle` → `oldtitle_ns`/`oldtitle_title`）。
- **delete/restore**：`UndeletePage`（`:assoc:count`）+ `DeleteLogFormatter`（restore 分支透传 count）。
- **revdel**：`RevDelList::getLogParams`（`4::type`/`5::ids`/`6::ofield`/`7::nfield`）+ `DeleteLogFormatter`（→ `type`/`ids`/`old`/`new` 位掩码对象；ids 逗号串 explode 成数组）。
- **newusers**：`AuthManager`（`4::userid`，create/create2/autocreate 同键）。`NewUsersLogFormatter` 无 API 侧 override，遗留行原样透传：`newusers/newusers` 行 `{}`，legacy `create` 行泄漏数字键（如 `{"0":"24409"}`，落索引签名）——`userid` 只来自命名格式发射点（ORG 实测），别把遗留行归到该键下。
- **rights**：`SpecialUserRights`/`UserGroupManager`/`UserGroupAssignmentService`（1.46 起发射点迁移，键不变）+ `RightsLogFormatter`（metadata 强制数组、expiry `formatExpiry` → `'infinity'`）。
- **contentmodel**：`ContentModelChange`（`oldmodel`/`newmodel`，复用 common 的开放联合 `ContentModel`——与 `prop=info`/`changecontentmodel` 同值域，别就地写成裸 `string`）。
- **merge**：`MergeHistory`（`4::dest`/`5::mergepoint`/`6::mergerevid`；1.45+ 另写 `merge-into` 行 `4::src`/`7::mergestart`/`8::mergestartid`）+ `MergeLogFormatter`（→ `dest_ns`/`dest_title`、ISO mergepoint；mergerevid 原样透传——续传点解析得字符串、`rev_id` 解析得数字，实测两形态都有）。**已知怪癖（1.45/1.46 探针行实测，勿再当缺陷重查）**：`$mapMergeInto` 把 `7::mergestart` 误重命名成 `7:timestamp:mergestartid`（键名笔误）；又因基类 `formatParametersForApi` 用 `+=` 不覆盖且改名项迭代序在后，merge-into 行上净效果是 `mergestart` 恒缺、`mergestartid` 保留 `8::` 的原始 id（值正确）。`mergestart` 只在 `merge/merge` 行出现，JSDoc 已注明；1.43 无 merge-into subtype，formatter 不认识、键原样透传。
- **import**：`ImportReporter`（`4:number:count`；interwiki 另有 `5:title-link:interwiki` → `interwiki_ns`/`interwiki_title`）。
- **upload**：`LocalFile::upload`（`img_sha1`/`img_timestamp`）+ `UploadLogFormatter`（timestamp 转 ISO）。
- **patrol**：`PatrolLog::buildParams`（`4::curid`/`5::previd`/`6::auto` 恒 0）+ `PatrolLogFormatter`（→ 数字/数字/布尔；autopatrol 不记日志 T184485，故 auto 恒 `false`）。
- **tag**：`ChangeTags::updateTags`（`4::revid`/`5::logid`/`6:list:tagsAdded`/…）+ `TagLogFormatter`（无 override，键经基类透传）——revid/logid 是各调用方裸传值，number/string/false 混杂（ORG 500 行：revid false 占 400、logid false 占 14；`false` = 打在另一种目标上，见打印行 `{"revid":8362370,"logid":false,…}`），两个键都放宽为 `number | string | false`。
- **managetags**：`ApiManageTags`（`tag`；`count` 仅 activate/deactivate/delete）。
- **pagelang**：`SpecialPageLanguage`（`4::oldlanguage`/`5::newlanguage`，默认语言带 `[def]` 后缀）。

版本边界（`@since` 已标）：`mergerevid` 1.42、`blockId`/`duration-l10n` 1.44、`merge/merge-into` 家族（`src_ns`/`src_title`/`mergestart`/`mergestartid`）1.45。

`suppress/*` 与 `delete/*` 同形：`MainConfigSchema::LogActionsHandlers` 把 `suppress/revision`/`suppress/event`/`suppress/delete` 指到 `DeleteLogFormatter`、`suppress/block`/`suppress/reblock` 指到 `BlockLogFormatter`，发射点同为 `RevDelList`/`BlockUser`——无独立 fixture，形状由源码钉住。

遗留行大多被归一化：formatters 的静态映射表同时覆盖位置键（PHP 数组 int 索引项）与 `N::name` 键，2006 年的 move 行实测也归一成 `target_ns`/`target_title`/`suppressredirect`。真正漏网的遗留键落索引签名 `unknown`（legacy newusers 行 `{"0":"24409"}`、block 行 `autoblock` 都是公共站老行实测抓到的）。**公共站老行是现成语料**：`lestart`/`leend` 往 2004–2008 打探针即可零成本验证归一化与遗留键值；「某版本 formatter 对某行输出什么」用探针行直接实证（见 §5「日志行探针」）。`renameuser` 等扩展注册的 log type 不进核心包（发射代码虽在 core，类型注册在扩展）；消费方按 `logparams.ts` 文件头示例 `declare module` 合并。

fixture：per-action spec 见 `fetch-fixtures.ts`（本地 1.43 为主；`block/reblock`/`upload`/`pagelang`/`import` 走 mediawiki.org）。本地事件是一次性造的（block/protect/move/merge/restore/revdel/patrol/tag/managetags/contentmodel/rights/create2），事件持久在 `mw-fixture` 库里、spec 可复现；容器重建后按 §5「登录与写接口」的令牌与权限要点重造。

### 未建模 / 不打算做

- **开放输出**：`parse` 的 `parseroutput`（整份序列化 ParserOutput，无界且随版本变）。
- **不打算做**：XML/feed 类（`opensearch`/`rsd`/`feed*`）与自描述类（`help`/`paraminfo`）——不返回可建模的数据形状；TMH 的 `action=timedtext` 走 `ApiFormatRaw` 直出 srt/vtt 文本。
- Wikibase 只建**客户端**读模块，仓库端实体读写 action 面太大另说；`Kartographer`（`prop=mapdata` 载荷为不透明 GeoJSON 串）等仍无包。
- Translate 扩展包覆盖读侧与低门槛写侧（统计、消息组、翻译集合、翻译记忆、`markfortranslation`、`translationreview`、`groupreview`、`aggregategroups`、`translationentitysearch`、`translatesandbox`、`translationstash`、`messagegroupsubscription`、`searchtranslations`）；仅 `managemessagegroups` 与 `managegroupsynchronizationcache` 未建模：其成功形状只在文件型消息组的 group-synchronization（changeset CDB）工作流中出现，需要文件组源文件变更 + 导入管线才能铺到，错误形状则是标准 `ApiErrorResponse`（已含在信封类型内）。
- `action=searchtranslations` 的 fixture 来自容器内手写的 `FixtureSearchTtmServer`（实现 `SearchableTtmServer`，注册为公共服务）：信封、`search.metadata.total` 与 `translations` 列表的线格式是真实输出；文档字段（`wiki`/`uri`/`localid`/`language`/`group`/`content`）与 `ElasticSearchTtmServer` 的索引字段及高亮覆盖逐一比对（`createDocument`/`getDocuments`）。真 Elasticsearch 后端的实测留待有需要时再验。
- `linkaccount`/`unlinkaccount`：成功需一个链接型认证提供方（CentralAuth 的 primary provider 不实现 account-link），本地环境不可达，勿再按「装 CentralAuth 即可」重查。
- `meta=siteinfo` 的 `general` 只列核心写入的键；站点 / 运维注入的键按扩展字段接缝处理，消费方自己 `declare module` 补。

### 真实环境限制（非可偷懒的入模门）

- Echo@1.39 与依赖它的 Thanks@1.39（上游分支已删，装不上）；GlobalUserInfo（Wikimedia 内部件，源码与实例都取不到）——这些模块的结论仍只靠逐版本源码与基线 fixture。
- `list=search` 的 `searchinfo.approximate_totalhits`（1.44+，值恒为 `true`，是标记不是计数）：本地复现需 CirrusSearch + Elasticsearch，不值得，见到实物再补 fixture。

### 参考来源

- 第三方 fv1 类型（MoegirlPedia）只用于决定**先覆盖哪些模块**，不作形状参考；凡形状 / fv2 语义一律以本仓库 fixture 为准，并用 paraminfo 清单与文档 / 源码交叉查缺。
- **参数名与枚举值会随版本漂移**（旧文档、参考站与基线可能都不同），选参数后务必看 fixture 是否带 `warnings`，有则改到干净。
