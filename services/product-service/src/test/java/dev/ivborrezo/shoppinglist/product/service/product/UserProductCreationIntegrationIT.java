package dev.ivborrezo.shoppinglist.product.service.product;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.ivborrezo.shoppinglist.product.service.category.repository.CategoryRepository;
import dev.ivborrezo.shoppinglist.product.service.common.CaloriesPerEnum;
import dev.ivborrezo.shoppinglist.product.service.common.UnitEnum;
import dev.ivborrezo.shoppinglist.product.service.product.dto.UserProductResponse;
import dev.ivborrezo.shoppinglist.product.service.product.repository.BaseProductRepository;
import dev.ivborrezo.shoppinglist.testsupport.TestAuth;
import dev.ivborrezo.shoppinglist.testsupport.TestUsers;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestConstructor;
import org.springframework.test.context.TestConstructor.AutowireMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.ObjectMapper;

/**
 * Test de integración del endpoint {@code POST /user-products}.
 *
 * <p>Verifica la creación de productos de usuario con body mínimo, el copy-on-create desde un
 * producto base (con los valores del seed V7 localizados en el {@code Accept-Language} de la
 * petición), la precedencia de los valores propios sobre el snapshot del base, y la validación
 * condicional de campos obligatorios.
 */
@SpringBootTest(webEnvironment = WebEnvironment.MOCK)
@AutoConfigureMockMvc
@TestConstructor(autowireMode = AutowireMode.ALL)
@Transactional
@Testcontainers
class UserProductCreationIntegrationIT {

  @Container @ServiceConnection
  static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

  private static final UUID OWNER_ID = TestUsers.USER_1;

  private final MockMvc mockMvc;

  private final ObjectMapper objectMapper;

  private final BaseProductRepository baseProductRepository;

  private final CategoryRepository categoryRepository;

  UserProductCreationIntegrationIT(
      MockMvc mockMvc,
      ObjectMapper objectMapper,
      BaseProductRepository baseProductRepository,
      CategoryRepository categoryRepository) {
    this.mockMvc = mockMvc;
    this.objectMapper = objectMapper;
    this.baseProductRepository = baseProductRepository;
    this.categoryRepository = categoryRepository;
  }

  /**
   * Crea un producto de usuario con body mínimo y devuelve 201 con la cabecera {@code Location}.
   */
  @Test
  void createUserProduct_minimalBody_returns201AndLocation() throws Exception {
    String body =
        """
        {
          "name": "Leche entera",
          "defaultUnit": "L",
          "caloriesPer": "ML"
        }
        """;

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isCreated())
            .andExpect(header().exists("Location"))
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.name()).isEqualTo("Leche entera");
    assertThat(created.defaultUnit()).isEqualTo(UnitEnum.L);
    assertThat(created.caloriesPer()).isEqualTo(CaloriesPerEnum.ML);
    assertThat(created.ownerId()).isEqualTo(OWNER_ID);
    assertThat(created.basedOnBaseId()).isNull();
  }

  /**
   * Crea un producto de usuario a partir del producto base 1 del seed V7 y devuelve los campos
   * copiados del snapshot, con el nombre y la descripción localizados al español.
   */
  @Test
  void createUserProduct_withBasedOnBaseId_copiesBaseValuesInRequestLanguage() throws Exception {
    UUID baseOnePublicId = baseProductPublicId(1L);
    String body =
        """
        {
          "basedOnBaseId": "%s"
        }
        """
            .formatted(baseOnePublicId);

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Accept-Language", "es")
                    .content(body))
            .andExpect(status().isCreated())
            .andExpect(header().exists("Location"))
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.name()).isEqualTo("Leche entera");
    assertThat(created.description()).isEqualTo("Leche de vaca entera, sin desnatar");
    assertThat(created.categoryId()).isEqualTo(categoryPublicId(1L));
    assertThat(created.defaultUnit()).isEqualTo(UnitEnum.L);
    assertThat(created.calories()).isNull();
    assertThat(created.caloriesPer()).isEqualTo(CaloriesPerEnum.ML);
    assertThat(created.basedOnBaseId()).isEqualTo(baseOnePublicId);
  }

  /**
   * Copia del producto base los campos anulables ausentes, incluida la descripción y las calorías
   * cuando el base las tiene informadas.
   */
  @Test
  void createUserProduct_withBasedOnBaseIdAndAbsentNullableFields_copiesBaseValues()
      throws Exception {
    UUID baseThreePublicId = baseProductPublicId(3L);
    String body =
        """
        {
          "basedOnBaseId": "%s"
        }
        """
            .formatted(baseThreePublicId);

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Accept-Language", "es")
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.name()).isEqualTo("Queso curado");
    assertThat(created.description())
        .isEqualTo("Queso de leche de oveja con maduración prolongada");
    assertThat(created.categoryId()).isEqualTo(categoryPublicId(1L));
    assertThat(created.calories()).isEqualTo(350);
    assertThat(created.basedOnBaseId()).isEqualTo(baseThreePublicId);
  }

  /**
   * Vacía descripción, categoría y calorías cuando llegan explícitamente con {@code null}, sin
   * heredar los valores del producto base.
   */
  @Test
  void createUserProduct_withBasedOnBaseIdAndExplicitNullableNulls_clearsFields() throws Exception {
    UUID baseThreePublicId = baseProductPublicId(3L);
    String body =
        """
        {
          "basedOnBaseId": "%s",
          "description": null,
          "categoryId": null,
          "calories": null
        }
        """
            .formatted(baseThreePublicId);

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Accept-Language", "es")
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.name()).isEqualTo("Queso curado");
    assertThat(created.description()).isNull();
    assertThat(created.categoryId()).isNull();
    assertThat(created.calories()).isNull();
    assertThat(created.basedOnBaseId()).isEqualTo(baseThreePublicId);
  }

  /**
   * Vacía la descripción cuando llega como cadena vacía y mantiene la copia del resto de campos
   * ausentes del producto base.
   */
  @Test
  void createUserProduct_withBasedOnBaseIdAndEmptyDescription_clearsDescriptionOnly()
      throws Exception {
    UUID baseThreePublicId = baseProductPublicId(3L);
    String body =
        """
        {
          "basedOnBaseId": "%s",
          "description": ""
        }
        """
            .formatted(baseThreePublicId);

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Accept-Language", "es")
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.description()).isNull();
    assertThat(created.categoryId()).isEqualTo(categoryPublicId(1L));
    assertThat(created.calories()).isEqualTo(350);
  }

  /**
   * Prefiere los valores propios del body sobre el snapshot cuando llegan con valor en los campos
   * anulables.
   */
  @Test
  void createUserProduct_withBasedOnBaseIdAndPresentValues_overridesBaseValues() throws Exception {
    String body =
        """
        {
          "basedOnBaseId": "%s",
          "description": "Descripción propia",
          "categoryId": "%s",
          "calories": 123
        }
        """
            .formatted(baseProductPublicId(3L), categoryPublicId(2L));

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Accept-Language", "es")
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.description()).isEqualTo("Descripción propia");
    assertThat(created.categoryId()).isEqualTo(categoryPublicId(2L));
    assertThat(created.calories()).isEqualTo(123);
  }

  /** Prefiere el {@code name} propio del body sobre el snapshot copiado del producto base. */
  @Test
  void createUserProduct_withBasedOnBaseIdAndOwnName_bodyNameWins() throws Exception {
    String body =
        """
        {
          "basedOnBaseId": "%s",
          "name": "Mi marca de leche"
        }
        """
            .formatted(baseProductPublicId(1L));

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.name()).isEqualTo("Mi marca de leche");
    assertThat(created.categoryId()).isEqualTo(categoryPublicId(1L));
    assertThat(created.defaultUnit()).isEqualTo(UnitEnum.L);
    assertThat(created.caloriesPer()).isEqualTo(CaloriesPerEnum.ML);
  }

  /** Rechaza con 400 el copy-on-create desde un producto base inexistente. */
  @Test
  void createUserProduct_withNonexistentBasedOnBaseId_returns400() throws Exception {
    String body =
        """
        {
          "basedOnBaseId": "%s"
        }
        """
            .formatted(UUID.randomUUID());

    mockMvc
        .perform(
            post("/user-products")
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  /**
   * Ignora el {@code ownerId} que intente enviarse en el body y asigna el usuario autenticado.
   *
   * @throws Exception si la petición MockMvc o la deserialización fallan
   */
  @Test
  void createUserProduct_withOwnerIdInBody_usesAuthenticatedUser() throws Exception {
    String body =
        """
        {
          "ownerId": "%s",
          "name": "Leche entera",
          "defaultUnit": "UNIT",
          "caloriesPer": "G"
        }
        """
            .formatted(TestUsers.USER_2);

    MvcResult result =
        mockMvc
            .perform(
                post("/user-products")
                    .with(TestAuth.user1())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn();

    UserProductResponse created =
        objectMapper.readValue(
            result.getResponse().getContentAsByteArray(), UserProductResponse.class);

    assertThat(created.ownerId()).isEqualTo(TestUsers.USER_1);
  }

  /** Rechaza con 400 un {@code defaultUnit} que no corresponde a ninguna {@link UnitEnum}. */
  @Test
  void createUserProduct_withInvalidDefaultUnit_returns400() throws Exception {
    String body =
        """
        {
          "name": "Producto con unidad inválida",
          "defaultUnit": "XYZ",
          "caloriesPer": "G"
        }
        """;

    mockMvc
        .perform(
            post("/user-products")
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  /**
   * Rechaza con 400 la ausencia de {@code name} cuando no hay {@code basedOnBaseId} que lo copie.
   */
  @Test
  void createUserProduct_withoutNameAndWithoutBasedOnBaseId_returns400() throws Exception {
    String body =
        """
        {
          "defaultUnit": "UNIT",
          "caloriesPer": "G"
        }
        """;

    mockMvc
        .perform(
            post("/user-products")
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  /**
   * Rechaza con 400 la ausencia de {@code defaultUnit} cuando no hay {@code basedOnBaseId} que lo
   * copie.
   */
  @Test
  void createUserProduct_withoutDefaultUnitAndWithoutBasedOnBaseId_returns400() throws Exception {
    String body =
        """
        {
          "name": "Leche entera",
          "caloriesPer": "G"
        }
        """;

    mockMvc
        .perform(
            post("/user-products")
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
  }

  /**
   * Rechaza con 400 la ausencia de {@code caloriesPer} cuando no hay {@code basedOnBaseId} que lo
   * copie.
   */
  @Test
  void createUserProduct_withoutCaloriesPerAndWithoutBasedOnBaseId_returns400() throws Exception {
    String body =
        """
        {
          "name": "Leche entera",
          "defaultUnit": "UNIT"
        }
        """;

    mockMvc
        .perform(
            post("/user-products")
                .with(TestAuth.user1())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest());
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
