# Limitações conhecidas

[Toda a documentação](README.md)

O que o Shieldon for JavaScript não faz, ou faz com uma compensação que
você deve conhecer antes de depender dele.

- **Banimentos são por endereço, contagens por rede.** Banimentos
  temporários e escalada são por endereço IP, enquanto os filtros
  contam clientes IPv6 por `/64` (`ipv6Prefix`). Um cliente que rotaciona
  endereços dentro do seu `/64` dispara os filtros novamente de imediato,
  já que a contagem é compartilhada, mas cada novo endereço recebe seu
  próprio banimento.
- **O firewall falha fechado.** Se um store estiver fora do
  ar, as requisições que passam pelo middleware falham (500, ou
  `next(error)`) em vez de passar sem verificação.
- **`node:sqlite` é síncrono.** Enquanto uma instrução espera pelo lock
  de outro processo, todo o event loop espera com ela; veja
  [Armazenamento](storage.md). Use MySQL ou PostgreSQL para vários
  processos.
- **Consultas DNS esperam pelo resolvedor.** As regras de rastreador
  confiável e rDNS esperam por uma resposta (até o `timeout` do
  `SystemResolver`, 2 segundos por padrão, por tentativa) antes que a
  requisição prossiga. As cotas de consulta e o `CachedResolver` as
  limitam; mantenha o timeout curto, ou use um resolvedor local com
  cache.
- **Sem painel administrativo, API REST ou servidor MCP.** Eles fazem
  parte da integração com Laravel do pacote PHP, que não foi portada. As
  ações, configurações, verificação de ordem e componentes que eles usam
  foram portados: veja [Configuração](configuration.md) e
  [Componentes de regras](rule-components.md).
- **Os componentes** não conseguem ler a query string nem o corpo da
  requisição (um `Visitor` não guarda nenhum dos dois).
- **As páginas são integradas.** As páginas do middleware são HTML
  simples com textos traduzíveis. Para páginas próprias, chame o
  `Firewall` diretamente e responda ao veredicto você mesmo; veja
  [O middleware](middleware.md#answering-the-verdict-yourself).
- **O Shieldon nunca altera o próprio firewall do servidor.** O Node.js
  não deve ser executado como root, então o nftables e o iptables ficam de fora
  por design. Para descartar clientes banidos antes que o Node.js seja
  executado, use os [firewalls de borda](edge-firewalls.md), ou o
  [fail2ban](fail2ban.md) em um único servidor acessado diretamente.

## Veja também {#see-also}

- [PORTING.md](../../../PORTING.md): cada diferença intencional em relação
  ao PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
