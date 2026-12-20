/**
 * Which Azure WAF policy the edge driver keeps its rules in: a Front
 * Door policy (Microsoft.Network/FrontDoorWebApplicationFirewallPolicies)
 * or an Application Gateway policy
 * (Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies).
 */
export const AzureWafPolicyType = {
  FrontDoor: 'front_door',
  ApplicationGateway: 'application_gateway',
} as const;

export type AzureWafPolicyType = (typeof AzureWafPolicyType)[keyof typeof AzureWafPolicyType];
