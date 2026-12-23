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
  'system.storage.hint.uncached': 'Toda requisição lê as configurações guardadas, sem cópia em cache: funciona, ao custo de uma leitura por requisição.',
  'system.row.node': 'Node.js',
  'system.state.rest_api.not_installed': 'Ainda não disponível nesta versão portada',
  'system.state.mcp.not_installed': 'Ainda não disponível nesta versão portada',
  'components.how.config': 'O pipeline do app define a ordem e quais etapas estão ativadas; o que você salva aqui tem prioridade, etapa por etapa, e “Voltar à configuração” descarta isso. As alterações valem a partir da próxima requisição; uma ordem com erro é recusada.',
  'components.fromConfig': 'A ordem é a do pipeline do app até você salvar uma aqui.',
  'components.resetConfirm': 'Descartar a ordem e as ativações salvas aqui? O pipeline do app volta a defini-las a partir da próxima requisição.',
  'components.resetDone': 'O pipeline volta a seguir o do app a partir da próxima requisição.',
  'probes.intro': 'Os grupos e os padrões deles vêm com o Shieldon; as configurações estáticas do app podem substituí-los (probes.catalogue) ou complementá-los (probes.extra). Desative grupos e adicione seus próprios padrões e exceções nas opções acima; um grupo adicionado por uma versão futura vem ativado. Uma rota do seu app prevalece sobre um padrão, mas um app de página única ou uma rota curinga responde a qualquer caminho: liste como exceções os caminhos que ele realmente atende.',
  'blocklist.keepBanNote': 'never_block passa então a ser guardado no banco de dados com a lista inteira em vigor; por isso, uma alteração posterior nas configurações estáticas do app só vale depois de usar “Usar valor da configuração” na página Firewalls de borda.',
  'ranges.manualList': '{edge} publica a lista em um endereço novo toda semana: edite-a abaixo.',
} satisfies PortMessages;
