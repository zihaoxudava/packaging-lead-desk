# 包装获客台 | Packaging Lead Desk

面向澳大利亚与阿联酋的定制硬礼盒、EVA 内衬获客工作台。

**在线使用** · [GitHub Pages](https://zihaoxudava.github.io/packaging-lead-desk/)

- 一键联网发现企业。查询 Overture Maps 开放商业目录和 OpenStreetMap 地图，再筛选入库。
- 174 条 Google / Bing 指令和 110 条定位词，支持市场、渠道与买家类型筛选。
- 「只看官网明确采购」从企业搜索结果里筛出官网已确认且有效的采购公告。官网上的商品、卖方报价入口、第三方询价与已截止公告不会计入。公开平台 RFQ 可另行查看和保存。
- 企业线索、询价、跟进日期，以及合格判定、优先开发、触达依据三张分卡。
- 本地文本提取、常见号码格式核验、JSON 备份、CSV 导入导出和保守去重。
- 双语开发话术、行业目录、企业核验、转口和渠道规则见页面中的实操手册。

## 数据保存

这个站点使用浏览器本地存储。操作数据不上传到本项目，没有账户或云同步。使用另一台设备时可导出并导入 JSON。浏览器清理存储前请备份。一键搜索获取公开商业和地图数据。搜索分类表示发现线索，不能证明小微资格、进口角色、现时采购或同意联系。搜寻、核验、询价的外部链接按对应平台规则使用。

导入的 CSV 至少需要 market（AU 或 AE）和 company_name 两列。可用界面导出完整表头。原始数据以自己的备份为准。公开联系方式不等于触达授权。评分是按录入证据计算，不能自动验证登记、营收、采购意图、号码存在或授权。

## 开发

纯静态页面（HTML、CSS、原生 JavaScript），无运行时依赖。从仓库目录运行 python -m http.server 8000 后在浏览器打开 http://localhost:8000。node --test test-core.mjs 运行评分、校验与导入测试，需 Node.js 20 以上。

访问手机浏览器的菜单可尝试添加到主屏幕，具体由浏览器支持情况决定。首次访问和外部检索需联网。

## 搜索数据来源

- 地图查询结果 © OpenStreetMap contributors，ODbL。https://www.openstreetmap.org/copyright 。查询由 Overpass dresel.systems 提供，地图数据通常按日更新。全部城市查询会按两国各一个城市做地图补充，其余重点城市由开放商业目录覆盖。
- 开放商业目录来自 Overture Maps 的 Places 数据与其数据贡献方，按相应发布许可。https://docs.overturemaps.org/attribution/ 。当前索引为 2026-11-18.0，原始数据按月发布。
- 仓库的 Build Overture business index 工作流可以重新生成澳洲及阿联酋索引文件。

## 采购证据

公开证据在 assets/purchase-evidence.json。官网核查只覆盖记录列出的页面及日期。添加确认的买家需求时，记录官网域名、原页、明确采购品、需求摘要、开放状态及已披露的截止日期。只有官方自发的有效采购标记会进入企业筛选。平台询价的采购主体和有效性分别核验。
