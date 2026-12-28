package dev.ivborrezo.shoppinglist.gateway.security;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.jspecify.annotations.Nullable;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * Ruta de identidad y estado de la sesión del borde.
 *
 * <p>Devuelve los datos de identidad del principal autenticado leídos de la sesión OIDC, sin
 * consultar al proveedor de identidad y sin exponer tokens. El nombre y el correo se omiten cuando
 * el principal no los aporta y la respuesta se marca como no almacenable.
 */
@RestController
public class SessionController {

  /**
   * Devuelve la identidad del usuario de la sesión actual.
   *
   * @return {@code 200} con los datos de identidad y {@code Cache-Control: no-store}
   */
  @GetMapping("/session")
  public Mono<ResponseEntity<SessionResponse>> session() {
    return ReactiveSecurityContextHolder.getContext()
        .map(SecurityContext::getAuthentication)
        .map(this::toResponse)
        .map(response -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response));
  }

  private SessionResponse toResponse(Authentication authentication) {
    Object principal = authentication.getPrincipal();
    String id = authentication.getName();
    if (principal instanceof OidcUser oidcUser) {
      return new SessionResponse(
          new SessionUser(
              id, text(oidcUser.getAttribute("name")), text(oidcUser.getAttribute("email"))));
    }
    if (principal instanceof Jwt jwt) {
      return new SessionResponse(
          new SessionUser(id, text(jwt.getClaim("name")), text(jwt.getClaim("email"))));
    }
    return new SessionResponse(new SessionUser(id, null, null));
  }

  private @Nullable String text(@Nullable Object value) {
    return value instanceof String text && !text.isBlank() ? text : null;
  }

  /**
   * Respuesta de la ruta de sesión con la identidad en el envoltorio {@code user}.
   *
   * @param user datos de identidad del usuario autenticado
   */
  public record SessionResponse(SessionUser user) {}

  /**
   * Datos de identidad del usuario autenticado.
   *
   * @param id identificador interno del usuario con formato UUID
   * @param name nombre del usuario si el proveedor lo aporta
   * @param email correo del usuario si el proveedor lo aporta
   */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record SessionUser(String id, @Nullable String name, @Nullable String email) {}
}
