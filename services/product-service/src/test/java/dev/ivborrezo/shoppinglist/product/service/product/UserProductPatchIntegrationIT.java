package dev.ivborrezo.shoppinglist.product.service.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.ivborrezo.shoppinglist.product.service.category.repository.CategoryRepository;
import dev.ivborrezo.shoppinglist.product.service.common.CaloriesPerEnum;
import dev.ivborrezo.shoppinglist.product.service.common.UnitEnum;
import dev.ivborrezo.shoppinglist.product.service.product.dto.UserProductResponse;
import dev.ivborrezo.shoppinglist.product.service.product.entity.UserProduct;
import dev.ivborrezo.shoppinglist.product.service.product.repository.BaseProductRepository;
import dev.ivborrezo.shoppinglist.testsupport.TestAuth;
import dev.ivborrezo.shoppinglist.testsupport.TestUsers;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.jpa.test.autoconfigure.AutoConfigureTestEntityManager;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.TestConstructor.AutowireMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

/**
 * Test de integración del endpoint {@code PATCH /user-products/{id}}.
 *
 * <p>Verifica la edición parcial de un producto de usuario: cada campo presente se actualiza, un
 * campo ausente no se toca, {@code null} vacía los campos anulables ({@code description}, {@code
 * categoryId} y {@code calories}) y se rechaza en los no anulables ({@code name}, {@code
 * defaultUnit} y {@code caloriesPer}); la descripción vacía equivale a {@code null}, el propietario
 * puede editar productos inactivos, {@code basedOnBaseId} es inmutable y se respetan los errores
 * {@code 403} y {@code 404}.
 */
@SpringBootTest(webEnvironment = WebEnvironment.MOCK)
@AutoConfigureMockMvc
@AutoConfigureTestEntityManager
@TestConstructor(autowireMode = AutowireMode.ALL)
@Transactional
@Testcontainers
class UserProductPatchIntegrationIT {

  @Container @ServiceConnection
  static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

  private static final UUID OWNER_ID = TestUsers.USER_1;

  private static final UUID OTHER_OWNER_ID = TestUsers.USER_2;

  private final MockMvc mockMvc;

  private final ObjectMapper objectMapper;

  private final TestEntityManager entityManager;

  private final BaseProductRepository baseProductRepository;

  private final CategoryRepository categoryRepository;

  UserProductPatchIntegrationIT(
      MockMvc mockMvc,
      ObjectMapper objectMapper,
      TestEntityManager entityManager,
      BaseProductRepository baseProductRepository,
      CategoryRepository categoryRepository) {
    this.mockMvc = mockMvc;
    this.objectMapper = objectMapper;
    this.entityManager = entityManager;
    this.baseProductRepository = baseProductRepository;
    this.categoryRepository = categoryRepository;
  }

  /** Actualiza los campos presentes del body y devuelve el DTO con los nuevos valores. */
  @Test
  void patchUserProduct_withMatchingOwner_updatesFields() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", null);
    persist(product);

    String body =
        """
        {
          "name": "Actualizado",
          "calories": 200
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.id()).isEqualTo(product.getPublicId());
    assertThat(updated.ownerId()).isEqualTo(OWNER_ID);
    assertThat(updated.name()).isEqualTo("Actualizado");
    assertThat(updated.calories()).isEqualTo(200);
    assertThat(updated.isActive()).isTrue();
  }

  /** Rechaza con 403 OWNER_MISMATCH cuando el propietario del token no coincide. */
  @Test
  void patchUserProduct_withMismatchedOwner_returns403() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", null);
    persist(product);

    String body =
        """
        {
          "name": "Intruso"
        }
        """;

    mockMvc
        .perform(
            patch("/user-products/" + product.getPublicId())
                .with(TestAuth.user2())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("OWNER_MISMATCH"));
  }

  /** Ignora en silencio el campo inmutable {@code basedOnBaseId} enviado en el body. */
  @Test
  void patchUserProduct_withBasedOnBaseId_ignoresImmutableField() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", null);
    product.setBasedOnBaseId(1L);
    persist(product);

    String body =
        """
        {
          "basedOnBaseId": "%s",
          "name": "Renombrado"
        }
        """
            .formatted(baseProductPublicId(2L));

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.name()).isEqualTo("Renombrado");
    assertThat(updated.basedOnBaseId()).isEqualTo(baseProductPublicId(1L));
  }

  /** Devuelve 404 USER_PRODUCT_NOT_FOUND cuando el identificador de producto no existe. */
  @Test
  void patchUserProduct_nonexistentId_returns404() throws Exception {
    String body =
        """
        {
          "name": "X"
        }
        """;

    mockMvc
        .perform(
            patch("/user-products/" + UUID.randomUUID())
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("USER_PRODUCT_NOT_FOUND"));
  }

  /** Mantiene la descripción cuando el campo está ausente del body. */
  @Test
  void patchUserProduct_withDescriptionAbsent_keepsDescription() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "name": "Renombrado"
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.description()).isEqualTo("Descripción de prueba");
  }

  /** Vacía la descripción cuando el campo llega con {@code null}. */
  @Test
  void patchUserProduct_withDescriptionNull_clearsDescription() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "description": null
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.description()).isNull();
  }

  /** Actualiza la descripción cuando el campo llega con valor. */
  @Test
  void patchUserProduct_withDescriptionValue_updatesDescription() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "description": "Nueva descripción"
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.description()).isEqualTo("Nueva descripción");
  }

  /** Vacía la descripción cuando el campo llega con cadena vacía. */
  @Test
  void patchUserProduct_withEmptyDescription_clearsDescription() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "description": ""
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.description()).isNull();
  }

  /** Mantiene la categoría cuando el campo está ausente del body. */
  @Test
  void patchUserProduct_withCategoryIdAbsent_keepsCategory() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "name": "Renombrado"
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.categoryId()).isEqualTo(categoryPublicId(1L));
  }

  /** Quita la categoría cuando el campo llega con {@code null}. */
  @Test
  void patchUserProduct_withCategoryIdNull_clearsCategory() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "categoryId": null
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.categoryId()).isNull();
  }

  /** Actualiza la categoría cuando el campo llega con un identificador válido. */
  @Test
  void patchUserProduct_withCategoryIdValue_updatesCategory() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "categoryId": "%s"
        }
        """
            .formatted(categoryPublicId(2L));

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.categoryId()).isEqualTo(categoryPublicId(2L));
  }

  /** Mantiene las calorías cuando el campo está ausente del body. */
  @Test
  void patchUserProduct_withCaloriesAbsent_keepsCalories() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "name": "Renombrado"
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.calories()).isEqualTo(150);
  }

  /** Vacía las calorías cuando el campo llega con {@code null}. */
  @Test
  void patchUserProduct_withCaloriesNull_clearsCalories() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "calories": null
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.calories()).isNull();
  }

  /** Actualiza las calorías cuando el campo llega con valor. */
  @Test
  void patchUserProduct_withCaloriesValue_updatesCalories() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "calories": 250
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.calories()).isEqualTo(250);
  }

  /** Rechaza con 400 VALIDATION_FAILED cuando el nombre llega con {@code null}. */
  @Test
  void patchUserProduct_withNullName_returns400ValidationFailed() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "name": null
        }
        """;

    patchAsUser1(product, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  /** Rechaza con 400 VALIDATION_FAILED cuando la unidad por defecto llega con {@code null}. */
  @Test
  void patchUserProduct_withNullDefaultUnit_returns400ValidationFailed() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "defaultUnit": null
        }
        """;

    patchAsUser1(product, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  /** Rechaza con 400 VALIDATION_FAILED cuando la unidad de calorías llega con {@code null}. */
  @Test
  void patchUserProduct_withNullCaloriesPer_returns400ValidationFailed() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "caloriesPer": null
        }
        """;

    patchAsUser1(product, body)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
  }

  /** Aplica un nombre vacío cuando el campo llega con cadena vacía. */
  @Test
  void patchUserProduct_withEmptyName_updatesNameToEmpty() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    persist(product);

    String body =
        """
        {
          "name": ""
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.name()).isEmpty();
  }

  /** Permite al propietario editar un producto inactivo y reactivarlo. */
  @Test
  void patchUserProduct_inactiveOwnedProduct_updatesAndReactivates() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    product.setIsActive(false);
    persist(product);

    String body =
        """
        {
          "name": "Reactivado",
          "isActive": true
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.name()).isEqualTo("Reactivado");
    assertThat(updated.isActive()).isTrue();
  }

  /** Actualiza los booleanos presentes y no toca los que llegan con {@code null}. */
  @Test
  void patchUserProduct_withShareFlagsAndNulls_updatesPresentAndKeepsNulls() throws Exception {
    UserProduct product = buildProduct(OWNER_ID, "Original", 150);
    product.setShareWithFriends(true);
    product.setIsActive(false);
    persist(product);

    String body =
        """
        {
          "shareWithListMembers": true,
          "shareWithFriends": null,
          "isActive": null
        }
        """;

    UserProductResponse updated = patchOk(product, body);

    assertThat(updated.shareWithListMembers()).isTrue();
    assertThat(updated.shareWithFriends()).isTrue();
    assertThat(updated.isActive()).isFalse();
  }

  /** Ejecuta el PATCH como usuario 1 y devuelve las acciones de la respuesta. */
  private ResultActions patchAsUser1(UserProduct product, String body) throws Exception {
    return mockMvc.perform(
        patch("/user-products/" + product.getPublicId())
            .with(TestAuth.user1())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  /** Ejecuta el PATCH como usuario 1 y deserializa la respuesta cuando es 200. */
  private UserProductResponse patchOk(UserProduct product, String body) throws Exception {
    MvcResult result = patchAsUser1(product, body).andExpect(status().isOk()).andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsByteArray(), UserProductResponse.class);
  }

  /**
   * Persiste el producto indicado dentro de la transacción del test y fuerza el {@code flush} para
   * que JPA asigne el identificador generado.
   *
   * @param product producto de usuario a insertar
   */
  private void persist(UserProduct product) {
    entityManager.persist(product);
    entityManager.flush();
  }

  /**
   * Construye un producto de usuario activo con los campos mínimos para los tests.
   *
   * @param ownerId propietario del producto
   * @param name nombre del producto
   * @param calories calorías del producto; {@code null} para dejarlas sin valor
   * @return entidad {@link UserProduct} con los valores indicados
   */
  private UserProduct buildProduct(UUID ownerId, String name, Integer calories) {
    UserProduct product = new UserProduct();
    product.setOwnerId(ownerId);
    product.setName(name);
    product.setDescription("Descripción de prueba");
    product.setCategoryId(1L);
    product.setDefaultUnit(UnitEnum.UNIT);
    product.setCalories(calories);
    product.setCaloriesPer(CaloriesPerEnum.G);
    product.setShareWithListMembers(false);
    product.setShareWithFriends(false);
    product.setIsActive(true);
    return product;
  }

  /**
   * Resuelve el identificador público del producto base con el identificador interno indicado.
   *
   * @param id identificador interno del producto base del seed
   * @return identificador público del producto base
   */
  private UUID baseProductPublicId(Long id) {
    return baseProductRepository.findById(id).orElseThrow().getPublicId();
  }

  /**
   * Resuelve el identificador público de la categoría con el identificador interno indicado.
   *
   * @param id identificador interno de la categoría del seed
   * @return identificador público de la categoría
   */
  private UUID categoryPublicId(Long id) {
    return categoryRepository.findById(id).orElseThrow().getPublicId();
  }
}
