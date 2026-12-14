import type { RecordDto } from "@shared/coordination";
import { client } from "@/api";

const endpoint = "/baselines/coordination";
export const manualTasks = async () => (await client.get<RecordDto[]>(endpoint)).data;
