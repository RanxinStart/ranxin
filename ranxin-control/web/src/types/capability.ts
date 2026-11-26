export interface CapabilitySignerDto {
  id: number;
  principal: string;
  public_key: string;
  user_id: number;
  enabled: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface CapabilitySignerRequestDto {
  principal: string;
  public_key: string;
  user_id: number;
  expires_at: string | null;
}

export interface CapabilitySignerUpdateDto {
  enabled?: boolean;
  expires_at?: string | null;
}

export interface CapabilityIssueRequestDto {
  principal: string;
  user_id: number;
  expires_at: string | null;
}

export interface CapabilityIssuedDto {
  signer: CapabilitySignerDto;
  private_key: string;
}
