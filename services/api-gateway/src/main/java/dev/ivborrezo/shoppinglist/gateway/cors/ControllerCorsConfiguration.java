package dev.ivborrezo.shoppinglist.gateway.cors;

import org.springframework.cloud.gateway.config.GlobalCorsProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.reactive.config.CorsRegistry;
import org.springframework.web.reactive.config.WebFluxConfigurer;

/**
 * Extiende la política CORS global del gateway a los controladores WebFlux del borde.
 *
 * <p>El gateway aplica la configuración global a sus rutas, pero las rutas de controlador como
 * {@code GET /session} o {@code GET /logout/continue} se resuelven con el mapeo de anotaciones de
 * WebFlux. Esta configuración replica la misma whitelist sobre ese mapeo para que el preflight y
 * las respuestas de los controladores respeten la política única del borde.
 */
@Configuration
public class ControllerCorsConfiguration implements WebFluxConfigurer {

  private final GlobalCorsProperties globalCorsProperties;

  /**
   * Inyecta la política CORS global compartida con el gateway.
   *
   * @param globalCorsProperties configuración global de CORS del borde
   */
  public ControllerCorsConfiguration(GlobalCorsProperties globalCorsProperties) {
    this.globalCorsProperties = globalCorsProperties;
  }

  @Override
  public void addCorsMappings(CorsRegistry registry) {
    globalCorsProperties
        .getCorsConfigurations()
        .forEach(
            (pattern, configuration) ->
                registry.addMapping(normalizePattern(pattern)).combine(configuration));
  }

  private String normalizePattern(String pattern) {
    if (pattern.startsWith("[") && pattern.endsWith("]")) {
      return pattern.substring(1, pattern.length() - 1);
    }
    return pattern;
  }
}
