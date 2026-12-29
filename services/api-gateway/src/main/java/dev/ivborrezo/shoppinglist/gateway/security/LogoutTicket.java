package dev.ivborrezo.shoppinglist.gateway.security;

import java.net.URI;
import java.time.Instant;

/**
 * Ticket de continuación del cierre de sesión emitido por el borde.
 *
 * <p>El token es opaco y de un solo uso; la dirección de cierre del proveedor permanece en el
 * almacén en memoria del borde y nunca viaja en la URL de continuación.
 *
 * @param token valor opaco del ticket
 * @param targetUri dirección de cierre del proveedor asociada al ticket
 * @param expiresAt instante a partir del cual el ticket deja de ser válido
 */
public record LogoutTicket(String token, URI targetUri, Instant expiresAt) {}
