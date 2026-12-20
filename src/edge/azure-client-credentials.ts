import { Secret } from '../alerts/secret.js';
import type { Clock } from '../contracts/clock.js';
import type { EdgeHttp } from '../contracts/edge-http.js';
import { rawUrlEncode } from '../support/php.js';
import { AccessToken } from './access-token.js';
import { AzureWafPolicy } from './azure-waf-policy.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/**
 * An Entra ID app registration signing in with its client secret, by the
 * OAuth 2.0 client credentials flow
 * (https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow):
 * POST https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token with
 * client_id, client_secret, scope "https://management.azure.com/.default"
 * and grant_type client_credentials. The access token is kept and reused
 * until a minute before it expires; the client secret is kept in a
 * Secret and redacted from every error.
 */
export class AzureClientCredentials {
  static readonly LOGIN = 'https://login.microsoftonline.com/';

  static readonly SCOPE = 'https://management.azure.com/.default';

  private readonly clientSecret: Secret;

  private token: AccessToken | null = null;

  /**
   * @param tenantId The directory's id (a GUID) or one of its domains ("contoso.onmicrosoft.com").
   * @param clientId The app's application (client) id, a GUID.
   * @param provider The service, for error messages.
   * @throws {InvalidEdgeSettingError} when the tenant, the client id or the secret is malformed; the message never quotes the secret.
   */
  constructor(
    readonly tenantId: string,
    readonly clientId: string,
    clientSecret: string,
    private readonly provider: string = AzureWafPolicy.PROVIDER,
  ) {
    if (!/^[A-Za-z0-9][A-Za-z0-9.-]{0,252}$/.test(tenantId)) {
      throw new InvalidEdgeSettingError('The Azure tenant id must be a GUID or a domain name.', 'azure_tenant_id');
    }

    if (!/^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(clientId)) {
      throw new InvalidEdgeSettingError('The Azure client id must be a GUID.', 'azure_client_id');
    }

    if (!/^[\x21-\x7E]{1,512}$/.test(clientSecret)) {
      throw new InvalidEdgeSettingError(
        'The Azure client secret must be printable ASCII without spaces.',
        'azure_client_secret',
      );
    }

    this.clientSecret = new Secret(clientSecret);
  }

  /**
   * An access token for Azure Resource Manager, signing in when the one
   * kept has expired or is about to.
   *
   * @throws {EdgeSyncFailedError} (rejects) when Entra ID refuses the credentials or cannot be reached.
   */
  async accessToken(http: EdgeHttp, clock: Clock): Promise<string> {
    const now = clock.now();

    if (!this.token?.isFreshAt(now)) {
      const body = [
        ['client_id', this.clientId],
        ['client_secret', this.clientSecret.reveal()],
        ['scope', AzureClientCredentials.SCOPE],
        ['grant_type', 'client_credentials'],
      ]
        .map(([name, value]) => `${rawUrlEncode(name ?? '')}=${rawUrlEncode(value ?? '')}`)
        .join('&');
      const response = await http.send(
        this.provider,
        'POST',
        `${AzureClientCredentials.LOGIN}${rawUrlEncode(this.tenantId)}/oauth2/v2.0/token`,
        { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
      );
      this.token = AccessToken.fromResponse(this.provider, response, now, [this.clientSecret.reveal()]);
    }

    return this.token.value.reveal();
  }
}
