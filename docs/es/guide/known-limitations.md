# Limitaciones conocidas

[Toda la documentación](README.md)

Lo que Shieldon for JavaScript no hace, o hace con un compromiso que
deberías conocer antes de confiar en ello.

- **Los bloqueos son por dirección; los conteos, por red.** Los bloqueos
  temporales y el escalado son por dirección IP, mientras que los filtros
  cuentan los clientes IPv6 por `/64` (`ipv6Prefix`). Un cliente que rota
  direcciones dentro de su `/64` vuelve a activar los filtros de
  inmediato, ya que el conteo es compartido, pero cada nueva dirección
  recibe su propio bloqueo.
- **El firewall falla de forma segura (fail-closed).** Si un almacén no
  está disponible, las peticiones que pasan por el middleware fallan
  (500, o `next(error)`) en lugar de pasar sin comprobarse.
- **`node:sqlite` es síncrono.** Mientras una sentencia espera el bloqueo
  de otro proceso, todo el bucle de eventos espera con ella; consulta
  [Almacenamiento](storage.md). Usa MySQL o PostgreSQL para varios
  procesos.
- **Las consultas DNS esperan al resolutor.** Las reglas de rastreadores de
  confianza y de rDNS esperan una respuesta (hasta el `timeout` de
  `SystemResolver`, 2 segundos por defecto, por intento) antes de que la
  petición continúe. Los presupuestos de consulta y `CachedResolver` las
  acotan; mantén el tiempo de espera corto o ejecuta un resolutor local con
  caché.
- **Sin panel de administración, API REST ni servidor MCP.** Forman parte
  de la integración con Laravel del paquete PHP, que no se ha portado. Las
  acciones, los ajustes, la comprobación del orden y los componentes que
  usan sí se han portado: consulta [Configuración](configuration.md) y
  [Componentes de reglas](rule-components.md).
- **Los componentes** no pueden leer la cadena de consulta ni el cuerpo
  (un `Visitor` no contiene ninguno de los dos).
- **Las páginas vienen integradas.** Las páginas del middleware son HTML
  simple con textos traducibles. Para páginas propias, llama directamente
  al `Firewall` y responde tú mismo al veredicto; consulta
  [El middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon nunca modifica el firewall del propio servidor.** Node.js no
  debe ejecutarse como root, por lo que nftables e iptables se dejan
  intactos por diseño. Para descartar a los clientes bloqueados antes de
  que se ejecute Node.js, usa los
  [firewalls perimetrales](edge-firewalls.md), o [fail2ban](fail2ban.md)
  en un único servidor al que se accede directamente.

## Consulta también {#see-also}

- [PORTING.md](../../../PORTING.md): cada diferencia intencionada respecto
  a PHP.
- [CHANGELOG.md](../../../CHANGELOG.md).
