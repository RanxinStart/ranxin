export interface ProjectDetailResponseDto {
  name: string;
  display_name: string;
  domain: string;
  extra_domains?: string[];
  entry_service: string;
  entry_port: number;
  health_path: string;
  dependencies?: string[];
  compose_file_path: string;
  description: string;
  status?: string;
}

export interface ProjectSummaryDto {
  compose_file_path: string;
  extra_domains?: string[];
  id: number;
  name: string;
  display_name: string;
  domain: string;
  entry_service: string;
  status: string;
  health_path: string;
  created_at: string;
}

/** 项目编辑表单的本地状态：多值字段在表单中以换行分隔的文本维护。 */
export interface ProjectFormState {
  name: string;
  display_name: string;
  domain: string;
  extra_domains: string;
  entry_service: string;
  entry_port: number;
  health_path: string;
  dependencies: string;
  compose_file_path: string;
  description: string;
}

export type ProjectWriteRequestDto = Omit<
  ProjectDetailResponseDto,
  "extra_domains" | "dependencies"
> & {
  extra_domains: string[];
  dependencies: string[];
};
