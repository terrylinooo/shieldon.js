/*
 * This port's words over the copied messages (PANEL.md, "Intended
 * differences"): the System page and the hints it shows speak of Node.js,
 * the app's options and this port, not of PHP, Laravel, .env or artisan.
 */
import type { PortMessages } from './types';

export default {
  'system.intro': 'Como esta instalação está configurada e se está saudável, sem ler o ambiente ou a configuração manualmente. Somente leitura: nada nesta página altera uma configuração.',
  'system.healthIntro': 'Verificações dos armazenamentos, das configurações e dos firewalls de borda, executadas sempre que esta página carrega, sem chamadas de rede.',
  'system.healthNetworkIntro': 'Verificações dos armazenamentos, das configurações e dos firewalls de borda: cada firewall de borda foi consultado sobre a sua lista.',
  'system.envVar': 'Ambiente:',
  'system.storageIntro': 'Os contadores de curta duração ficam no armazenamento de contadores; as regras, o log do firewall e as configurações, no banco de dados ou, sem um, na memória deste processo. Esvaziar o armazenamento de contadores só reinicia os contadores: nenhum bloqueio é removido.',
  'system.storage.settings.what': 'O que foi alterado na página Configurações, por cima das configurações estáticas que o app fornece.',
  'system.storage.hint.single_server': 'Funciona bem em um único servidor com um único processo. Com vários processos, ou atrás de um balanceador de carga, cada um conta por conta própria, e as requisições distribuídas entre os servidores ficam abaixo dos limites: use um servidor de banco de dados ou um cache compartilhado.',
  'system.storage.custom': 'O armazenamento próprio do app, fornecido no lugar do Shieldon:',
  'mcp.notInstalledHint': 'O servidor MCP ainda não está disponível nesta versão portada.',
  'logo.configured': 'Definido nas opções do painel do app',
  'edge.unreadable': 'Não foi possível ler o estado da sincronização. Execute "npx shieldon migrate".',
  'secret.hintConfig': 'Vem das configurações estáticas que o app fornece e não fica guardado aqui. Um valor informado aqui é guardado criptografado e nunca mais exibido.',
  'edgePage.proxyNone': 'Nenhuma: os proxies confiáveis passados ao firewall definem o IP do cliente.',
  'system.storage.hint.uncached': 'Toda requisição lê as configurações guardadas, sem cópia em cache: funciona, ao custo de uma leitura por requisição.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Ainda não disponível nesta versão portada',
  'system.state.mcp.not_installed': 'Ainda não disponível nesta versão portada',
} satisfies PortMessages;
