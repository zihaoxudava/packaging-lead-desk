# 包装获客台 | Packaging Lead Desk

面向全球市场的定制礼品盒获客工作台。主推磁吸盒、天地盖、抽屉盒、香水和首饰礼盒。EVA 可选配。

- [自动获客](https://zihaoxudava.github.io/packaging-lead-desk/#smart)。后台每天从 Overture 目录与轮换城市的 OpenStreetMap 挑选至多 48 个新域名，实际访问官网、筛排名、排除同行并更新名单。首页直接显示结果，可按市场筛选、保存及下载 CSV。
- [展会与海关](https://zihaoxudava.github.io/packaging-lead-desk/#signals)。主办方已确认的展会日历及展商入口。英国公开 HMRC 货号 48195000 的进口记录连到已复核官网商务入口。后台复查已匹配企业的历史进口月份。
- [实施提示词](INTELLIGENT_LEAD_DESK_PROMPT.md) · [私有邮件与自动跟进](mail/README.md)。邮件工作进程可由运营者在私有环境接通邮箱，公共页面没有发件接口。
- [全球联网搜索](https://zihaoxudava.github.io/packaging-lead-desk/#search)。按大洲、国家或城市搜索公开商业数据，按买家类型筛选，把候选加入线索。
- [采购询价](https://zihaoxudava.github.io/packaging-lead-desk/#rfq)。逐条查看采购品、数量、规格、发布时间。内衬可筛要求 EVA、接受 EVA、泡棉材质待核或其他内衬。
- 企业搜索默认筛除有同类自制证据或明显生产信号的线索，优先找礼品经销、外采包装商、转口贸易商和消费品牌。企业可能未在公开资料披露产线，入库前复核其礼盒是自制还是外采。
- 企业搜索里的「只看官网明确采购」从结果中筛出已核实且仍有效的买方官网公告。核验范围以证据记录为准。更多采购线索可从「公开平台询价」查看。
- 澳大利亚和阿联酋有专门的渠道、市场指令和核验流程。其他市场也有按六类买家组织的 Google、Bing 和平台定位词。
- 本地台账提供合格判定、优先开发和触达依据评分，以及文本提取、号码格式检查、去重、CSV 导入导出、JSON 备份。

## 数据保存

台账保存在当前浏览器内。换设备可导出并导入 JSON。清理浏览器存储前请备份。CSV 至少需填写 `market`（两位代码，例如 AU、AE、GB）和 `company_name`。可从界面导出完整字段。全球开放目录和地图提供企业候选，企业规模、注册状态、采购意图和联系授权需独立核实。

## 搜索数据来源

- 全球和大洲模式加载已发布的公开商业中心索引。选择具体国家或城市，系统还会查询对应地区的地图。目录和地图覆盖因城市而异。在线索发现里排除中国大陆市场和常见供应商平台、已知头部连锁，其他企业仍需核规模和归属。
- Overture Maps Foundation 的 Places 数据取自 2026-11-18.0 发布版。[数据来源及许可](https://docs.overturemaps.org/attribution/)。
- 地图结果版权归 OpenStreetMap 贡献者，遵循 ODbL，查询经 Overpass 服务。地图更新时间显示在搜索结果中。[OpenStreetMap 版权](https://www.openstreetmap.org/copyright) · [Overpass 区域实例](https://ovp.dresel.systems/)。
- 国家及城市选项基于 GeoNames 和开源国家列表。[GeoNames 数据](https://www.geonames.org/export/) · [World Countries](https://github.com/mledoze/countries)。
- 工作流 `Build global Overture indexes` 构建区域数据。澳洲和阿联酋的索引也可通过各自的原工作流重建。

## 采购证据

公开证据位于 `assets/purchase-evidence.json`。官网证据记录核验日期、买家官网及原页、明确采购品、需求摘要、开放状态和已披露的截止日。平台询价保留原帖与发布时间。买方身份、企业规模和目前是否还收报价需复核。

在「补充搜索」可直接搜澳大利亚、阿联酋或全球，指定国家后可选城市和买家类型。搜索合并开放目录、该城市的地图候选、已核官网及已发布的历史进口证据。来源旁显示覆盖、返回量和失败原因。搜索结果可先查看后保存，或把当前筛选的全部候选导出为 CSV。匿名采购询价单独保留原址，平台、社媒和商会支持从指令库或原站补查。

GitHub Actions 每天 08:23（北京时间，排队可能延迟）自动发现、读取企业官网并发布实际核查批次。前端展示建档数量、排除数、页面证据与最近运行时间。读取跳过会明确计数。同一个域名已经查过会延后复查。自动名单里的产品应用和外采信号独立于当前采购。只有核实有效的买家官网需求才进「官网明确采购」，网站联系信息本身不能作为自动发件授权。

## 本地开发

静态 HTML、CSS 和 JavaScript。运行 `python -m http.server 8000` 并访问 `http://localhost:8000`。`node --test test-core.mjs` 运行数据和规则测试。移动浏览器可打开同一链接，支持添加到主屏幕的浏览器也可使用该选项。
