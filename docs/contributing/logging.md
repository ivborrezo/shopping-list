# Convenciones de logging

- Logs internos **en inglés** siempre, independientemente del `locale` de
  la petición.
- Niveles: `ERROR` (rompe el flujo), `WARN` (anomalía recuperable),
  `INFO` (eventos de negocio), `DEBUG` (detalle técnico, desactivado por
  defecto).
- Salida siempre a **stdout**, nunca a fichero. Formato por perfil:
  `local` = texto plano con `correlationId` entre corchetes; resto =
  JSON estructurado (logstash-logback-encoder), **especificación pendiente
  de la fase de observabilidad**. Hasta entonces rige el formato por
  defecto de Spring Boot.
- **MDC** para contexto ambiental de la petición en los servicios servlet
  (`correlationId`, `userId`, `locale`); **KV (structured arguments)**
  para datos puntuales del evento (`listId`, `productId`).
- `correlationId`: cabecera `X-Correlation-Id` (se reutiliza si llega, se
  genera un UUID si no); en los servicios servlet se establece en MDC en un
  filtro y se limpia con `MDC.clear()` en `finally`; se propaga en llamadas
  REST internas vía interceptor del `RestClient` y en eventos como header. El
  API Gateway es reactivo y renderiza el identificador desde el `Reactor
  Context` con el puente `context-propagation`: su detalle vive en
  [logging.md](../logging.md).

Para el detalle completo (motivos e implementación), ver
[logging.md](../logging.md).
