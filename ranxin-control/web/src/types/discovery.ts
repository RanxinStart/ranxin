export interface DiscoveredServiceDto {
  entry_service: string;
  domain: string;
  extra_domains: string[];
  entry_port: number;
  compose_file_path: string;
  container_name: string | null;
  running: boolean;
  health_status: string | null;
}
