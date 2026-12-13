export interface GitPullDto {
  before: GitStatusDto;
  after: GitStatusDto;
  output: string;
}

export interface GitStatusDto {
  branch: string;
  commit: string;
  remote_url: string | null;
  dirty: boolean;
  behind: number | null;
}
