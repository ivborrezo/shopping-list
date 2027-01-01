package dev.ivborrezo.shoppinglist.gateway.security;

import java.net.URI;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Almacén en memoria de tickets de continuación del cierre de sesión.
 *
 * <p>Cada ticket tiene un valor opaco aleatorio, una vida corta configurable y un único uso. Al
 * consumirse se retira del almacén; los caducados se descartan en cada emisión y consumo. El estado
 * es local a la instancia del borde, igual que el almacén de sesiones.
 */
@Component
public class LogoutTicketStore {

  private static final int TOKEN_BYTES = 32;

  private final Map<String, LogoutTicket> tickets = new ConcurrentHashMap<>();

  private final Duration ticketTtl;

  private final Clock clock;

  private final SecureRandom secureRandom = new SecureRandom();

  /**
   * Crea el almacén con la caducidad configurada y el reloj del borde.
   *
   * @param properties configuración de seguridad del borde
   * @param clock reloj con el que se mide la caducidad de los tickets
   */
  public LogoutTicketStore(GatewaySecurityProperties properties, Clock clock) {
    this.ticketTtl = properties.logoutTicketTtl();
    this.clock = clock;
  }

  /**
   * Emite un ticket nuevo para la dirección de cierre del proveedor indicada.
   *
   * @param targetUri dirección de cierre del proveedor que consumirá el ticket
   * @return ticket emitido con su valor opaco y su caducidad
   */
  public LogoutTicket issue(URI targetUri) {
    purgeExpired();
    Instant expiresAt = clock.instant().plus(ticketTtl);
    String token;
    LogoutTicket ticket;
    do {
      token = newToken();
      ticket = new LogoutTicket(token, targetUri, expiresAt);
    } while (tickets.putIfAbsent(token, ticket) != null);
    return ticket;
  }

  /**
   * Consume un ticket retirándolo del almacén para que no pueda reutilizarse.
   *
   * @param token valor opaco recibido en la ruta de continuación, puede ser nulo
   * @return la dirección de cierre asociada si el ticket existe y no ha caducado
   */
  public Optional<URI> consume(@Nullable String token) {
    purgeExpired();
    if (token == null || token.isBlank()) {
      return Optional.empty();
    }
    LogoutTicket ticket = tickets.remove(token);
    if (ticket == null || !ticket.expiresAt().isAfter(clock.instant())) {
      return Optional.empty();
    }
    return Optional.of(ticket.targetUri());
  }

  private void purgeExpired() {
    Instant now = clock.instant();
    for (Map.Entry<String, LogoutTicket> entry : tickets.entrySet()) {
      if (!entry.getValue().expiresAt().isAfter(now)) {
        tickets.remove(entry.getKey(), entry.getValue());
      }
    }
  }

  private String newToken() {
    byte[] bytes = new byte[TOKEN_BYTES];
    secureRandom.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
}
