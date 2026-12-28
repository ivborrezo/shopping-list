package dev.ivborrezo.shoppinglist.gateway.security;

import static org.assertj.core.api.Assertions.assertThat;

import dev.ivborrezo.shoppinglist.gateway.support.MutableClock;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class LogoutTicketStoreTest {

  private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

  private static final URI TARGET =
      URI.create("http://provider.test/logout?client_id=gateway-client");

  private final MutableClock clock = new MutableClock(START);

  private final LogoutTicketStore store =
      new LogoutTicketStore(properties(Duration.ofSeconds(10)), clock);

  @Test
  void issuedTicketIsOpaqueAndConsumedOnce() {
    LogoutTicket ticket = store.issue(TARGET);

    assertThat(ticket.token()).isNotBlank().doesNotContain("provider").doesNotContain("http");
    assertThat(ticket.expiresAt()).isEqualTo(START.plusSeconds(10));
    assertThat(store.consume(ticket.token())).contains(TARGET);
    assertThat(store.consume(ticket.token())).isEmpty();
  }

  @Test
  void issuedTicketsAreUnique() {
    LogoutTicket first = store.issue(TARGET);
    LogoutTicket second = store.issue(TARGET);

    assertThat(first.token()).isNotEqualTo(second.token());
    assertThat(store.consume(first.token())).contains(TARGET);
    assertThat(store.consume(second.token())).contains(TARGET);
  }

  @Test
  void expiredTicketIsNotConsumed() {
    LogoutTicket ticket = store.issue(TARGET);

    clock.advance(Duration.ofSeconds(11));

    assertThat(store.consume(ticket.token())).isEmpty();
  }

  @Test
  void missingOrBlankTicketIsNotConsumed() {
    assertThat(store.consume(null)).isEmpty();
    assertThat(store.consume("")).isEmpty();
    assertThat(store.consume("   ")).isEmpty();
  }

  private static GatewaySecurityProperties properties(Duration logoutTicketTtl) {
    return new GatewaySecurityProperties(
        "http://test-oidc.local/realms/shopping-list-test",
        "sub",
        "roles",
        Duration.ofMinutes(30),
        10_000,
        logoutTicketTtl);
  }
}
