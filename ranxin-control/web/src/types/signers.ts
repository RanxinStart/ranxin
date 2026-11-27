export interface SignerDto {
  id: number;
  principal: string;
  display_name: string | null;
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
  display_name?: string;
  expires_at?: string | null;
}

export interface SignerClaimDto {
  keyid: string;
  principal: string;
  public_key: string | null;
  ip_address: string | null;
  user_agent: string | null;
  device: Record<string, string> | null;
  status: "pending" | "claimed" | "expired";
  created_at: string;
  expires_at: string;
  claimed_at: string | null;
  claimed_by: number | null;
  signer_id: number | null;
  claimed_by_me: boolean;
  signer_enabled: boolean | null;
}
