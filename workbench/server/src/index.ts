import { createWorkbenchServer } from "./app.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig();
const server = createWorkbenchServer(config);

server.listen(config.port, config.host, () => {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  console.log(`[workbench] 工作台已启动: http://${config.host}:${port}`);
  console.log(`[workbench] 工作区: ${config.root}`);
});
