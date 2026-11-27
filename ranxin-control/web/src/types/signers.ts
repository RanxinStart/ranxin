export interface SignerDto {
  id: number;
  principal: string;
  public_key: string;
  user_id: number;
  enabled: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface SignerRequestDto {
  principal: string;
  public_key: string;
  user_id: number;
  expires_at: string | null;
}

export interface SignerUpdateDto {
  enabled?: boolean;
  expires_at?: string | null;
}

export interface IssueSignerRequestDto {
  principal: string;
  user_id: number;
  expires_at: string | null;
}

export interface IssuedSignerDto {
  signer: SignerDto;
  private_key: string;
}
