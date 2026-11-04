export interface LifecycleEventDto {
  id: number;
  action: string;
  status: string;
  output: string | null;
  triggered_by: string | null;
  created_at: string;
  updated_at: string;
}
