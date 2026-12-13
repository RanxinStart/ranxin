import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import { addPermission } from "@/rust/fs";

systemConfig.getConfig("gameFolder").then((folder) => {
  if (folder) addPermission(folder);
});
