package dev.ivborrezo.shoppinglist.gateway.security;

import java.net.URI;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Ruta de continuación del cierre de sesión en dos pasos.
 *
 * <p>No exige sesión: consume el ticket de un solo uso y redirige a la dirección de cierre del
 * proveedor guardada en el almacén o, si el ticket falta, no existe, ya se usó o ha caducado, al
 * origen configurado de la interfaz.
 */
@RestController
public class LogoutContinueController {

  private final LogoutTicketStore ticketStore;

  private final GatewayFrontendProperties frontendProperties;

  /**
   * Inyecta el almacén de tickets y el origen de la interfaz.
   *
   * @param ticketStore almacén de tickets de continuación
   * @param frontendProperties configuración del origen de la interfaz
   */
  public LogoutContinueController(
      LogoutTicketStore ticketStore, GatewayFrontendProperties frontendProperties) {
    this.ticketStore = ticketStore;
    this.frontendProperties = frontendProperties;
  }

  /**
   * Consume el ticket y redirige al proveedor o al origen de la interfaz.
   *
   * @param ticket valor opaco del ticket de continuación
   * @return redirección {@code 302} al destino del cierre
   */
  @GetMapping("/logout/continue")
  public ResponseEntity<Void> continueLogout(
      @RequestParam(name = "ticket", required = false) @Nullable String ticket) {
    URI target =
        ticketStore.consume(ticket).orElseGet(() -> URI.create(frontendProperties.baseUrl()));
    return ResponseEntity.status(HttpStatus.FOUND).location(target).build();
  }
}
