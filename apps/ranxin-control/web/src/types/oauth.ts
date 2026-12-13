export interface OAuthGrantDto {
  id: string;
  client_name: string;
  resource: string;
  scope: string;
  created_at: string;
  expires_at: string;
  revoked: boolean;
}

export interface OAuthResourceDto {
  name: string;
  resource: string;
  scopes: string[];
}

export interface OAuthConsentDto {
  client_name: string;
  client_id: string;
  resource: string;
  resource_name: string;
  scope: string;
  redirect_uri: string;
  csrf_token: string;
  username: string;
}
