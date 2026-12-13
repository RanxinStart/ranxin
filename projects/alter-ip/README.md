# 动态域名更新工具

这是保留旧版依赖清单的源码副本。未迁入打包脚本产物或云凭证。打包入口为 package.json 的 build 脚本，产物 setIp.js 不入库。

运行 index.js 会调用外部 IP 查询并更新真实云端 DNS 记录和备注。仅在明确需要时运行，需预先在进程环境配置 ALICLOUD_ACCESS_KEY_ID、ALICLOUD_ACCESS_KEY_SECRET、ALIDNS_RECORD_ID、ALIDNS_RR。不要将值写入源码或日志。收纳时只做语法检查，未联网执行。
