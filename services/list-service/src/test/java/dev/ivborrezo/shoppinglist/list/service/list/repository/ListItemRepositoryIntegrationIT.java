package dev.ivborrezo.shoppinglist.list.service.list.repository;

import static org.assertj.core.api.Assertions.assertThat;

import dev.ivborrezo.shoppinglist.list.service.common.ProductType;
import dev.ivborrezo.shoppinglist.list.service.list.entity.ListItem;
import dev.ivborrezo.shoppinglist.list.service.list.entity.ShoppingList;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.jpa.test.autoconfigure.AutoConfigureTestEntityManager;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.TestConstructor.AutowireMode;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Test de integración de {@link ListItemRepository}.
 *
 * <p>Verifica el orden {@code purchased ASC, created_at ASC, id ASC}, el filtrado por lista y la
 * búsqueda por identificador público contra PostgreSQL real (Testcontainers).
 */
@SpringBootTest(webEnvironment = WebEnvironment.MOCK)
@AutoConfigureTestEntityManager
@TestConstructor(autowireMode = AutowireMode.ALL)
@Transactional
@Testcontainers
class ListItemRepositoryIntegrationIT {

  @Container @ServiceConnection
  static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

  private static final UUID OWNER_ID = UUID.fromString("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee");

  private final ShoppingListRepository shoppingListRepository;

  private final ListItemRepository repository;

  private final TestEntityManager entityManager;

  /**
   * Inyecta las dependencias por constructor, sin {@code @Autowired} por campo.
   *
   * @param shoppingListRepository repositorio de listas para preparar la lista padre
   * @param repository repositorio de ítems bajo test
   * @param entityManager gestor JPA para fijar fechas de alta deterministas en los tests
   */
  ListItemRepositoryIntegrationIT(
      ShoppingListRepository shoppingListRepository,
      ListItemRepository repository,
      TestEntityManager entityManager) {
    this.shoppingListRepository = shoppingListRepository;
    this.repository = repository;
    this.entityManager = entityManager;
  }

  /**
   * Comprueba que los ítems pendientes van primero y que, dentro de cada grupo, ordenan por fecha
   * de alta ascendente y desempatan por id interno.
   */
  @Test
  void findByListId_returnsPendingItemsFirstThenByCreatedAtAndId() {
    ShoppingList list = shoppingListRepository.saveAndFlush(buildList());
    Instant base = Instant.parse("2026-01-01T10:00:00Z");
    ListItem pendingLater = repository.saveAndFlush(buildItem(list.getId(), false, "Leche tarde"));
    setCreatedAt(pendingLater, base.plusSeconds(20));
    ListItem purchasedEarlier =
        repository.saveAndFlush(buildItem(list.getId(), true, "Pan pronto"));
    setCreatedAt(purchasedEarlier, base);
    ListItem pendingEarlier =
        repository.saveAndFlush(buildItem(list.getId(), false, "Huevos pronto"));
    setCreatedAt(pendingEarlier, base.plusSeconds(10));
    ListItem pendingTie = repository.saveAndFlush(buildItem(list.getId(), false, "Leche empate"));
    setCreatedAt(pendingTie, base.plusSeconds(10));
    ListItem purchasedLater = repository.saveAndFlush(buildItem(list.getId(), true, "Pan tarde"));
    setCreatedAt(purchasedLater, base.plusSeconds(5));
    assertThat(pendingEarlier.getId()).isLessThan(pendingTie.getId());

    List<ListItem> items =
        repository.findByListIdOrderByPurchasedAscCreatedAtAscIdAsc(list.getId());

    assertThat(items)
        .extracting(ListItem::getPublicId)
        .containsExactly(
            pendingEarlier.getPublicId(),
            pendingTie.getPublicId(),
            pendingLater.getPublicId(),
            purchasedEarlier.getPublicId(),
            purchasedLater.getPublicId());
  }

  /** Comprueba que solo se devuelven los ítems de la lista consultada. */
  @Test
  void findByListId_returnsOnlyItemsOfTheList() {
    ShoppingList list = shoppingListRepository.saveAndFlush(buildList());
    ShoppingList other = shoppingListRepository.saveAndFlush(buildList());
    repository.saveAndFlush(buildItem(list.getId(), false, "Leche"));
    repository.saveAndFlush(buildItem(other.getId(), false, "Pan"));

    List<ListItem> items =
        repository.findByListIdOrderByPurchasedAscCreatedAtAscIdAsc(list.getId());

    assertThat(items).hasSize(1);
    assertThat(items.get(0).getDisplayName()).isEqualTo("Leche");
  }

  /** Comprueba la búsqueda por identificador público (existente e inexistente). */
  @Test
  void findByPublicId_returnsMatchingItem() {
    ShoppingList list = shoppingListRepository.saveAndFlush(buildList());
    ListItem item = repository.saveAndFlush(buildItem(list.getId(), false, "Leche"));

    assertThat(repository.findByPublicId(item.getPublicId())).contains(item);
    assertThat(repository.findByPublicId(UUID.randomUUID())).isEmpty();
  }

  /**
   * Construye una lista sin persistir para el propietario de test.
   *
   * @return entidad {@link ShoppingList} sin persistir
   */
  private ShoppingList buildList() {
    ShoppingList list = new ShoppingList();
    list.setOwnerId(OWNER_ID);
    list.setName("Lista");
    return list;
  }

  /**
   * Fija en base de datos la fecha de alta de un ítem ya persistido.
   *
   * @param item ítem persistido
   * @param createdAt fecha de alta a fijar
   */
  private void setCreatedAt(ListItem item, Instant createdAt) {
    entityManager
        .getEntityManager()
        .createNativeQuery("UPDATE list_item SET created_at = :createdAt WHERE id = :id")
        .setParameter("createdAt", Timestamp.from(createdAt))
        .setParameter("id", item.getId())
        .executeUpdate();
    entityManager.clear();
  }

  /**
   * Construye un ítem sin persistir.
   *
   * @param listId id interno de la lista propietaria
   * @param purchased estado de compra
   * @param displayName snapshot del nombre del producto
   * @return entidad {@link ListItem} sin persistir
   */
  private ListItem buildItem(Long listId, boolean purchased, String displayName) {
    ListItem item = new ListItem();
    item.setListId(listId);
    item.setProductId(UUID.randomUUID());
    item.setProductType(ProductType.BASE);
    item.setDisplayName(displayName);
    item.setPurchased(purchased);
    return item;
  }
}
