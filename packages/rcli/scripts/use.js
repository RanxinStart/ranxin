const { execSync } = require("child_process");
const { rmSync } = require("fs");
const { version } = require("../package.json");

execSync(
  `npm run build & npm pack && npm i -g file:./stardev-rcli-${version}.tgz`
);
rmSync(`./stardev-rcli-${version}.tgz`)
