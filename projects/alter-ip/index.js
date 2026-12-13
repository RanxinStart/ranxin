const Core = require("@alicloud/pop-core");
const dayjs = require("dayjs");
const { execFileSync } = require("node:child_process");
const { isIPv4 } = require("node:net");

function required(key) {
  if (!process.env[key]?.trim()) throw new Error("缺少运行配置 " + key);
  return process.env[key];
}

var client = new Core({
  accessKeyId: required("ALICLOUD_ACCESS_KEY_ID"),
  accessKeySecret: required("ALICLOUD_ACCESS_KEY_SECRET"),

  endpoint: "https://alidns.aliyuncs.com",
  apiVersion: "2015-01-09",
});

var options = {
  method: "POST",
  formatParams: false,
};

const RecordId = required("ALIDNS_RECORD_ID");
const RR = required("ALIDNS_RR");

function getPublicIP() {
  const services = ["https://ifconfig.me/ip", "https://icanhazip.com", "https://ipinfo.io/ip"];

  for (const url of services) {
    try {
      const ip = execFileSync("curl", ["-fsS", "--max-time", "8", url], {
        encoding: "utf8",
        timeout: 10000,
      }).trim();
      if (isIPv4(ip)) return ip;
    } catch (e) {
      // 尝试下一个服务
      console.log(`尝试服务失败: ${url}`);
    }
  }
  throw new Error("所有 IP 查询服务都失败了");
}

async function update() {
  try {
    // 获取公网 IP
    const ip = getPublicIP();
    console.log("获取到的 IP:", ip);

    // 请求修改记录值
    await client.request(
      "UpdateDomainRecord",
      {
        RecordId,
        RR,
        Type: "A",
        Value: ip,
      },
      options,
    );

    await client.request(
      "UpdateDomainRecordRemark",
      {
        RecordId,
        Remark: "更新于 " + dayjs().format("MM月DD日 HH时mm分ss秒"),
      },
      options,
    );
  } catch (error) {
    console.error("更新失败，请核对运行配置。");
    process.exitCode = 1;
  }
}
if (require.main === module) update();
