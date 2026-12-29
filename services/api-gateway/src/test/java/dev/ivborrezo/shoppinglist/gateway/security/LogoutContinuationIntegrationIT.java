package dev.ivborrezo.shoppinglist.gateway.security;

import static org.assertj.core.api.Assertions.assertThat;

import dev.ivborrezo.shoppinglist.gateway.support.GatewayTestDestinations;
import dev.ivborrezo.shoppinglist.gateway.support.LogoutTicketClockTestConfiguration;
import dev.ivborrezo.shoppinglist.gateway.support.MutableClock;
import dev.ivborrezo.shoppinglist.gateway.support.OidcLoginTestClient;
import dev.ivborrezo.shoppinglist.gateway.support.OidcLoginTestClient.LoginSession;
import dev.ivborrezo.shoppinglist.gateway.support.TestOidcProvider;
import dev.ivborrezo.shoppinglist.testsupport.TestUsers;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.TestConstructor.AutowireMode;
import org.springframework.test.web.reactive.server.ExchangeResult;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Test de integración del cierre de sesión en dos pasos del borde.
 *
 * <p>Cubre la petición {@code POST /logout} con CSRF que responde con una ruta de continuación y un
 * ticket opaco de un solo uso, el rechazo sin CSRF, el consumo del ticket en {@code GET
 * /logout/continue} sin sesión para redirigir al proveedor con {@code client_id} y {@code
 * post_logout_redirect_uri} sin {@code id_token_hint}, y la vuelta al origen de la interfaz cuando
 * el ticket falta, no existe, ya se usó o ha caducado.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
@Import(LogoutTicketClockTestConfiguration.class)
@TestConstructor(autowireMode = AutowireMode.ALL)
class LogoutContinuationIntegrationIT {

  private static final String FRONTEND_ORIGIN = "http://frontend.test";

  private static final String ALLOWED_BROWSER_ORIGIN = "http://localhost:5173";

  private static final String SESSION_COOKIE = OidcLoginTestClient.SESSION_COOKIE;

  private static final GatewayTestDestinations DESTINATIONS = GatewayTestDestinations.start();

  private final WebTestClient webTestClient;

  private final OidcLoginTestClient loginClient;

  private final MutableClock ticketClock;

  private final ObjectMapper objectMapper = JsonMapper.builder().build();

  /**
   * Inyecta el cliente HTTP, el reloj de tickets y prepara el flujo de login.
   *
   * @param webTestClient cliente contra el servidor real en puerto aleatorio
   * @param ticketClock reloj avanzable del almacén de tickets
   */
  @Autowired
  LogoutContinuationIntegrationIT(WebTestClient webTestClient, MutableClock ticketClock) {
    this.webTestClient = webTestClient;
    this.loginClient = new OidcLoginTestClient(webTestClient, DESTINATIONS.oidcProvider());
    this.ticketClock = ticketClock;
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    DESTINATIONS.register(registry);
    registry.add("gateway.frontend.base-url", () -> FRONTEND_ORIGIN);
  }

  @AfterAll
  static void stopDestinations() {
    DESTINATIONS.stop();
  }

  @BeforeEach
  void resetDestinations() {
    DESTINATIONS.productService().resetAll();
    DESTINATIONS.listService().resetAll();
  }

  @Test
  void postLogoutWithoutCsrf_returns403AccessDenied() {
    LoginSession session = loginClient.login();

    ExchangeResult result =
        webTestClient
            .post()
            .uri("/logout")
            .cookie(SESSION_COOKIE, session.sessionCookie())
            .exchange()
            .expectStatus()
            .isForbidden()
            .returnResult();

    assertThat(result.getResponseHeaders().getContentType())
        .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
    assertThat(new String(result.getResponseBodyContent(), StandardCharsets.UTF_8))
        .contains("\"code\":\"ACCESS_DENIED\"")
        .contains("\"status\":403");

    webTestClient
        .get()
        .uri("/session")
        .cookie(SESSION_COOKIE, session.sessionCookie())
        .exchange()
        .expectStatus()
        .isOk();
  }

  @Test
  void postLogoutWithCsrf_returnsContinueUrlWithOpaqueTicketAndClearsSession() {
    LoginSession session = loginClient.login();

    ExchangeResult result = loginClient.logout(session);

    assertThat(result.getStatus()).isEqualTo(HttpStatus.OK);
    assertThat(result.getResponseHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_JSON);
    ResponseCookie cleared = result.getResponseCookies().getFirst(SESSION_COOKIE);
    assertThat(cleared).isNotNull();
    assertThat(cleared.getMaxAge()).isEqualTo(Duration.ZERO);
    assertThat(cleared.getValue()).isEmpty();

    String continueUrl = continueUrlOf(result);
    assertThat(continueUrl).matches("/logout/continue\\?ticket=[A-Za-z0-9_-]+");
    assertThat(continueUrl)
        .doesNotContain(TestOidcProvider.ACCESS_TOKEN)
        .doesNotContain("http")
        .doesNotContain("/protocol/openid-connect/logout");
  }

  @Test
  void postLogoutWithCsrf_addsCorsHeadersForAllowedOrigin() {
    LoginSession session = loginClient.login();

    ExchangeResult result =
        webTestClient
            .post()
            .uri("/logout")
            .header(HttpHeaders.ORIGIN, ALLOWED_BROWSER_ORIGIN)
            .cookie(OidcLoginTestClient.SESSION_COOKIE, session.sessionCookie())
            .cookie(OidcLoginTestClient.CSRF_COOKIE, session.csrfToken())
            .header(OidcLoginTestClient.CSRF_HEADER, session.csrfToken())
            .exchange()
            .expectStatus()
            .isOk()
            .returnResult();

    HttpHeaders headers = result.getResponseHeaders();
    assertThat(headers.getAccessControlAllowOrigin()).isEqualTo(ALLOWED_BROWSER_ORIGIN);
    assertThat(headers.getAccessControlAllowCredentials()).isTrue();
  }

  @Test
  void continueWithValidTicket_redirectsToProviderLogoutWithoutIdTokenHint() {
    LoginSession session = loginClient.login();
    String continueUrl = continueUrlOf(loginClient.logout(session));

    ExchangeResult result =
        webTestClient.get().uri(continueUrl).exchange().expectStatus().isFound().returnResult();

    URI location = result.getResponseHeaders().getLocation();
    assertThat(location).isNotNull();
    assertThat(location.toString())
        .startsWith(TestUsers.TEST_ISSUER + "/protocol/openid-connect/logout");
    Map<String, String> query =
        UriComponentsBuilder.fromUri(location).build().getQueryParams().toSingleValueMap();
    assertThat(query.get("client_id")).isEqualTo(TestOidcProvider.CLIENT_ID);
    assertThat(UriUtils.decode(query.get("post_logout_redirect_uri"), StandardCharsets.UTF_8))
        .isEqualTo(FRONTEND_ORIGIN);
    assertThat(query).doesNotContainKey("id_token_hint");
    assertThat(location.toString()).doesNotContain(TestOidcProvider.ACCESS_TOKEN);

    ExchangeResult reused =
        webTestClient.get().uri(continueUrl).exchange().expectStatus().isFound().returnResult();
    assertThat(reused.getResponseHeaders().getLocation()).hasToString(FRONTEND_ORIGIN);
  }

  @Test
  void continueWithMissingOrUnknownTicket_redirectsToFrontendOrigin() {
    for (String continueUrl : List.of("/logout/continue", "/logout/continue?ticket=unknown")) {
      ExchangeResult result =
          webTestClient.get().uri(continueUrl).exchange().expectStatus().isFound().returnResult();

      assertThat(result.getResponseHeaders().getLocation()).hasToString(FRONTEND_ORIGIN);
    }
  }

  @Test
  void continueWithExpiredTicket_redirectsToFrontendOrigin() {
    LoginSession session = loginClient.login();
    String continueUrl = continueUrlOf(loginClient.logout(session));

    ticketClock.advance(Duration.ofSeconds(11));

    ExchangeResult result =
        webTestClient.get().uri(continueUrl).exchange().expectStatus().isFound().returnResult();

    assertThat(result.getResponseHeaders().getLocation()).hasToString(FRONTEND_ORIGIN);
  }

  private String continueUrlOf(ExchangeResult result) {
    assertThat(result.getStatus()).isEqualTo(HttpStatus.OK);
    JsonNode body;
    try {
      body =
          objectMapper.readTree(
              new String(result.getResponseBodyContent(), StandardCharsets.UTF_8));
    } catch (Exception exception) {
      throw new AssertionError("La respuesta de cierre no es JSON válido", exception);
    }
    JsonNode continueUrl = body.get("continueUrl");
    assertThat(continueUrl).as("continueUrl de la respuesta de cierre").isNotNull();
    return continueUrl.asString();
  }
}
