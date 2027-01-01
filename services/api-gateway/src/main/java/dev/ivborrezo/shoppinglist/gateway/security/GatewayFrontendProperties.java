package dev.ivborrezo.shoppinglist.gateway.security;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuración del origen de la interfaz al que redirige el borde.
 *
 * <p>El callback del inicio de sesión y el cierre en el proveedor apuntan siempre a un único origen
 * configurado por entorno. La URL debe ser absoluta, con esquema HTTP o HTTPS y host, para evitar
 * redirecciones abiertas.
 *
 * @param baseUrl origen absoluto de la interfaz
 */
@ConfigurationProperties("gateway.frontend")
public record GatewayFrontendProperties(String baseUrl) {

  /**
   * Valida que el origen de la interfaz tenga una URL absoluta HTTP o HTTPS.
   *
   * @throws IllegalArgumentException si la URL está vacía, no es absoluta o no usa HTTP(S)
   */
  public GatewayFrontendProperties {
    if (baseUrl == null || baseUrl.isBlank()) {
      throw new IllegalArgumentException("gateway.frontend.base-url must be configured");
    }
    URI uri;
    try {
      uri = URI.create(baseUrl);
    } catch (IllegalArgumentException exception) {
      throw new IllegalArgumentException(
          "gateway.frontend.base-url must be a valid URL", exception);
    }
    if (!uri.isAbsolute() || uri.getHost() == null) {
      throw new IllegalArgumentException(
          "gateway.frontend.base-url must be an absolute URL with a host");
    }
    String scheme = uri.getScheme();
    if (!"http".equals(scheme) && !"https".equals(scheme)) {
      throw new IllegalArgumentException("gateway.frontend.base-url must use http or https");
    }
  }
}
