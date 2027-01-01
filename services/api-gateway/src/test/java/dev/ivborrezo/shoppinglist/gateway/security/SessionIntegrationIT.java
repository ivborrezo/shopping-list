package dev.ivborrezo.shoppinglist.gateway.security;

import static org.assertj.core.api.Assertions.assertThat;

import dev.ivborrezo.shoppinglist.gateway.correlation.CorrelationContext;
import dev.ivborrezo.shoppinglist.gateway.support.GatewayTestDestinations;
import dev.ivborrezo.shoppinglist.gateway.support.OidcLoginTestClient;
import dev.ivborrezo.shoppinglist.gateway.support.OidcLoginTestClient.LoginSession;
import dev.ivborrezo.shoppinglist.gateway.support.TestOidcProvider;
import dev.ivborrezo.shoppinglist.testsupport.TestUsers;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.TestConstructor.AutowireMode;
import org.springframework.test.web.reactive.server.ExchangeResult;
import org.springframework.test.web.reactive.server.WebTestClient;

/**
 * Test de integración de la ruta de identidad y estado de la sesión del borde.
 *
 * <p>Cubre la respuesta {@code 200} con los datos de identidad leídos de la sesión OIDC, la omisión
 * de nombre y correo cuando el proveedor no los aporta, la cabecera {@code Cache-Control:
 * no-store}, las cabeceras CORS de la respuesta {@code 200} con origen permitido y el rechazo
 * {@code 401 UNAUTHENTICATED} con cabeceras CORS cuando no hay sesión.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
@TestConstructor(autowireMode = AutowireMode.ALL)
class SessionIntegrationIT {

  private static final String ALLOWED_ORIGIN = "http://localhost:5173";

  private static final GatewayTestDestinations DESTINATIONS = GatewayTestDestinations.start();

  private final WebTestClient webTestClient;

  private final OidcLoginTestClient loginClient;

  /**
   * Inyecta el cliente HTTP y prepara el flujo de login.
   *
   * @param webTestClient cliente contra el servidor real en puerto aleatorio
   */
  @Autowired
  SessionIntegrationIT(WebTestClient webTestClient) {
    this.webTestClient = webTestClient;
    this.loginClient = new OidcLoginTestClient(webTestClient, DESTINATIONS.oidcProvider());
  }

  @DynamicPropertySource
  static void destinations(DynamicPropertyRegistry registry) {
    DESTINATIONS.register(registry);
  }

  @AfterAll
  static void stopDestinations() {
    DESTINATIONS.stop();
  }

  @Test
  void session_withAuthenticatedSession_returnsIdentity() {
    LoginSession session = loginClient.login();

    ExchangeResult result =
        webTestClient
            .get()
            .uri("/session")
            .cookie(OidcLoginTestClient.SESSION_COOKIE, session.sessionCookie())
            .exchange()
            .expectStatus()
            .isOk()
            .returnResult();

    assertThat(result.getResponseHeaders().getCacheControl()).isEqualTo("no-store");
    String body = new String(result.getResponseBodyContent(), StandardCharsets.UTF_8);
    assertThat(body)
        .contains("\"id\":\"" + TestUsers.USER_1 + "\"")
        .contains("\"name\":\"" + TestOidcProvider.USER_NAME + "\"")
        .contains("\"email\":\"" + TestOidcProvider.USER_EMAIL + "\"")
        .doesNotContain(TestOidcProvider.ACCESS_TOKEN)
        .doesNotContain("id_token")
        .doesNotContain("access_token");
  }

  @Test
  void session_withOrigin_returnsCorsHeaders() {
    LoginSession session = loginClient.login();

    ExchangeResult result =
        webTestClient
            .get()
            .uri("/session")
            .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
            .cookie(OidcLoginTestClient.SESSION_COOKIE, session.sessionCookie())
            .exchange()
            .expectStatus()
            .isOk()
            .returnResult();

    HttpHeaders headers = result.getResponseHeaders();
    assertThat(headers.getAccessControlAllowOrigin()).isEqualTo(ALLOWED_ORIGIN);
    assertThat(headers.getAccessControlAllowCredentials()).isTrue();
    assertThat(headers.getVary()).contains(HttpHeaders.ORIGIN);
    assertThat(headers.getAccessControlExposeHeaders()).contains(CorrelationContext.HEADER_NAME);
  }

  @Test
  void session_withoutNameAndEmail_omitsMissingFields() {
    LoginSession session = loginClient.login(TestUsers.USER_1, null, null);

    ExchangeResult result =
        webTestClient
            .get()
            .uri("/session")
            .cookie(OidcLoginTestClient.SESSION_COOKIE, session.sessionCookie())
            .exchange()
            .expectStatus()
            .isOk()
            .returnResult();

    String body = new String(result.getResponseBodyContent(), StandardCharsets.UTF_8);
    assertThat(body)
        .contains("\"user\":{\"id\":\"" + TestUsers.USER_1 + "\"}")
        .doesNotContain("\"name\"")
        .doesNotContain("\"email\"");
  }

  @Test
  void session_withoutSession_returns401WithCorsHeaders() {
    ExchangeResult result =
        webTestClient
            .get()
            .uri("/session")
            .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
            .exchange()
            .expectStatus()
            .isEqualTo(HttpStatus.UNAUTHORIZED)
            .returnResult();

    HttpHeaders headers = result.getResponseHeaders();
    assertThat(headers.getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
    assertThat(headers.getAccessControlAllowOrigin()).isEqualTo(ALLOWED_ORIGIN);
    assertThat(headers.getAccessControlAllowCredentials()).isTrue();
    assertThat(new String(result.getResponseBodyContent(), StandardCharsets.UTF_8))
        .contains("\"code\":\"UNAUTHENTICATED\"")
        .contains("\"status\":401");
  }
}
