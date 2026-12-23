import type { MessageKey } from '../en';

/** The keys this port adds, in every language: the System page's rows and states of this runtime. */
export type PortKey = 'system.row.node' | 'system.state.rest_api.not_installed' | 'system.state.mcp.not_installed';

/** A language's words of this port: some of the copied messages reworded, and the keys it adds. */
export type PortMessages = Partial<Record<MessageKey, string>> & Record<PortKey, string>;
