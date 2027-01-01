package dev.ivborrezo.shoppinglist.gateway.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class GatewayFrontendPropertiesTest {

  @Test
  void configuresFrontendOrigin() {
    GatewayFrontendProperties properties = bind(Map.of("base-url", "http://localhost:5173"));

    assertThat(properties.baseUrl()).isEqualTo("http://localhost:5173");
  }

  @Test
  void blankOrigin_failsBinding() {
    assertThatThrownBy(() -> bind(Map.of("base-url", "")))
        .hasRootCauseMessage("gateway.frontend.base-url must be configured");
  }

  @Test
  void relativeOrigin_isRejected() {
    assertThatThrownBy(() -> bind(Map.of("base-url", "/frontend")))
        .hasRootCauseMessage("gateway.frontend.base-url must be an absolute URL with a host");
  }

  @Test
  void nonHttpOrigin_isRejected() {
    assertThatThrownBy(() -> bind(Map.of("base-url", "ftp://frontend.test")))
        .hasRootCauseMessage("gateway.frontend.base-url must use http or https");
  }

  private GatewayFrontendProperties bind(Map<String, String> values) {
    Map<String, Object> prefixed = new LinkedHashMap<>();
    values.forEach((key, value) -> prefixed.put("gateway.frontend." + key, value));
    MapConfigurationPropertySource source = new MapConfigurationPropertySource(prefixed);
    return new Binder(source)
        .bind("gateway.frontend", Bindable.of(GatewayFrontendProperties.class))
        .orElseThrow(
            () -> new IllegalStateException("gateway.frontend did not bind to properties"));
  }
}
