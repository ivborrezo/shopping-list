package dev.ivborrezo.shoppinglist.gateway.support;

import dev.ivborrezo.shoppinglist.gateway.security.GatewaySecurityProperties;
import dev.ivborrezo.shoppinglist.gateway.security.LogoutTicketStore;
import java.time.Instant;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * Configuración de test que hace avanzable el reloj de los tickets de cierre de sesión.
 *
 * <p>Sustituye solo el almacén de tickets por uno con reloj controlable y conserva el resto de la
 * cadena de seguridad de producción.
 */
@TestConfiguration
public class LogoutTicketClockTestConfiguration {

  private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

  /**
   * Reloj avanzable compartido por el almacén de tickets de test.
   *
   * @return reloj de test en un instante fijo
   */
  @Bean
  MutableClock logoutTicketTestClock() {
    return new MutableClock(START);
  }

  /**
   * Almacén de tickets de producción con el reloj avanzable de test.
   *
   * @param properties configuración de seguridad del borde
   * @param clock reloj avanzable de test
   * @return almacén de tickets de test
   */
  @Bean
  @Primary
  LogoutTicketStore logoutTicketTestStore(
      GatewaySecurityProperties properties, MutableClock clock) {
    return new LogoutTicketStore(properties, clock);
  }
}
