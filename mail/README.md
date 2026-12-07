# 私有邮箱自动跟进

这是可运行的私有 SMTP／IMAP 工作进程。公共网页提供精准客户筛选和原始证据。邮箱账户、联系人授权、收发记录和 SQLite 数据库存放在你控制的机器或私有后台。公共网页不接触这些数据。

## 启动前

准备一个用于询盘的专用业务邮箱。邮箱服务必须支持通过应用授权 SMTP TLS 465 和 IMAP TLS 993。密码放在私有环境变量或运行平台密钥库。凭据请勿写进聊天、源码、公开仓库、短名单和 CSV。

| 环境变量 | 用途 |
| --- | --- |
| LEAD_EMAIL_ADDRESS | 发件邮箱，也是收询盘的专用邮箱 |
| LEAD_EMAIL_BRAND | 发件显示名称 |
| LEAD_EMAIL_SIGNATURE | 真实企业名称、可核地址及商务联系信息 |
| LEAD_EMAIL_APP_PASSWORD | 邮箱提供商授权的应用密码 |
| LEAD_SMTP_HOST / LEAD_IMAP_HOST | SMTP、IMAP 提供商的域名 |
| LEAD_EMAIL_ENABLED | 确认账户、授权和适用规则后设为 yes |

使用 Py 3.12 或以上。以下是本地示例，地址、企业、授权记录都是虚构的。真实收件人逐个核查并登记。邮箱必须固定给同一私有数据库。

    python mail/worker.py --database D:/Codex/private/lead-mail.sqlite enroll --email buyer@example.test --company "Sample Buyer" --basis express --evidence "Consent ID and current email scope recorded internally" --expires YYYY-MM-DD
    python mail/worker.py --database D:/Codex/private/lead-mail.sqlite queue buyer@example.test
    python mail/worker.py --database D:/Codex/private/lead-mail.sqlite run --loop

第一个命令记录明示邮件同意或已审查、范围明确的供应商邀请（`invited`）。第二个命令加入一次发件队列。第三个命令先收信再按授权发送，每 120 秒轮询，默认 UTC 日上限 5 封。邮箱、同意、发送范围及停发规则由业务经营者核实。可使用已经配置的私有常驻进程运行。

- 只对匹配原发件线程的相关回复发送一次规格补问。已有规格、报价、付款、合同、附件等交人工。提供明确企业签名和退订方式。
- 退订、明确拒绝和已匹配的永久投递失败会停发。自动回执不会产生回复。
- `status` 查看私有统计。 `review` 查看需要人工处理的主题与不确定投递。收到不确定状态时，核邮箱已发记录再用 `resolve ID sent` 或 `resolve ID failed` 解除，系统不会自动重发。
- `pause` 停止出站并可继续收信，`resume` 恢复符合条件的待发任务。 `suppress 地址` 主动停止对应地址。
- 首轮精准名单中的公开入口与平台普通账号均未录入发件授权，不能直接喂给发信程序。
- [ACMA 商业消息规则](https://www.acma.gov.au/avoid-sending-spam) · [Google 应用专用密码](https://support.google.com/accounts/answer/185833)

## 测试

    python -m unittest discover -s mail -v

回归通过回环 SMTP 与 IMAP 服务实际收发协议数据，覆盖独立授权、初发、同线程问规格、无关发件人、自动回执、重放、退订以及投递不确定停发。回环测试没有联系实际买家。
