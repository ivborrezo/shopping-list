package dev.ivborrezo.shoppinglist.product.service.product.dto;

import dev.ivborrezo.shoppinglist.product.service.common.CaloriesPerEnum;
import dev.ivborrezo.shoppinglist.product.service.common.UnitEnum;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Petición de creación de un producto de usuario del catálogo personal.
 *
 * <p>Los campos se validan con Bean Validation en la capa de controller vía {@code @Valid}. Cada
 * campo anulable ({@code description}, {@code categoryId} y {@code calories}) recuerda si venía
 * presente en el body: Jackson invoca el setter tanto con valor como con {@code null} y no lo
 * invoca si el campo falta. Con {@code basedOnBaseId}, un campo ausente se copia del producto base
 * en el locale de la petición, mientras que un campo presente con {@code null} se vacía sin copiar
 * el valor del base; {@code description: ""} equivale a vaciar la descripción.
 *
 * <p>{@code name}, {@code defaultUnit} y {@code caloriesPer} son obligatorios salvo que se indique
 * {@code basedOnBaseId}, en cuyo caso se copian del producto base; la comprobación de esa regla
 * condicional se realiza en la capa de servicio. El propietario se asigna siempre desde el usuario
 * autenticado, por lo que no forma parte de la petición. {@code basedOnBaseId} queda en el producto
 * creado como trazabilidad inmutable de su origen. {@code defaultUnit} y {@code caloriesPer} se
 * tipan con los enums de dominio ({@link UnitEnum}, {@link CaloriesPerEnum}), de modo que Jackson
 * rechaza con 400 los valores inválidos.
 */
public class CreateUserProductRequest {

  @Size(max = 128)
  private @Nullable String name;

  private @Nullable String description;
  private boolean descriptionPresent;

  private @Nullable UUID categoryId;
  private boolean categoryIdPresent;

  private @Nullable UUID basedOnBaseId;

  private @Nullable UnitEnum defaultUnit;

  private @Nullable Integer calories;
  private boolean caloriesPresent;

  private @Nullable CaloriesPerEnum caloriesPer;

  private @Nullable Boolean shareWithListMembers;

  private @Nullable Boolean shareWithFriends;

  /** Devuelve el valor de {@code name}; puede ser {@code null}. */
  public @Nullable String getName() {
    return name;
  }

  /** Registra el campo {@code name} del body. */
  public void setName(@Nullable String name) {
    this.name = name;
  }

  /** Indica si el campo {@code description} venía presente en el body. */
  public boolean hasDescription() {
    return descriptionPresent;
  }

  /** Devuelve el valor de {@code description}; puede ser {@code null}. */
  public @Nullable String getDescription() {
    return description;
  }

  /** Registra el campo {@code description} del body como presente. */
  public void setDescription(@Nullable String description) {
    this.description = description;
    this.descriptionPresent = true;
  }

  /** Indica si el campo {@code categoryId} venía presente en el body. */
  public boolean hasCategoryId() {
    return categoryIdPresent;
  }

  /** Devuelve el valor de {@code categoryId}; puede ser {@code null}. */
  public @Nullable UUID getCategoryId() {
    return categoryId;
  }

  /** Registra el campo {@code categoryId} del body como presente. */
  public void setCategoryId(@Nullable UUID categoryId) {
    this.categoryId = categoryId;
    this.categoryIdPresent = true;
  }

  /** Devuelve el valor de {@code basedOnBaseId}. */
  public @Nullable UUID getBasedOnBaseId() {
    return basedOnBaseId;
  }

  /** Registra el campo {@code basedOnBaseId} del body. */
  public void setBasedOnBaseId(@Nullable UUID basedOnBaseId) {
    this.basedOnBaseId = basedOnBaseId;
  }

  /** Devuelve el valor de {@code defaultUnit}; puede ser {@code null}. */
  public @Nullable UnitEnum getDefaultUnit() {
    return defaultUnit;
  }

  /** Registra el campo {@code defaultUnit} del body. */
  public void setDefaultUnit(@Nullable UnitEnum defaultUnit) {
    this.defaultUnit = defaultUnit;
  }

  /** Indica si el campo {@code calories} venía presente en el body. */
  public boolean hasCalories() {
    return caloriesPresent;
  }

  /** Devuelve el valor de {@code calories}; puede ser {@code null}. */
  public @Nullable Integer getCalories() {
    return calories;
  }

  /** Registra el campo {@code calories} del body como presente. */
  public void setCalories(@Nullable Integer calories) {
    this.calories = calories;
    this.caloriesPresent = true;
  }

  /** Devuelve el valor de {@code caloriesPer}; puede ser {@code null}. */
  public @Nullable CaloriesPerEnum getCaloriesPer() {
    return caloriesPer;
  }

  /** Registra el campo {@code caloriesPer} del body. */
  public void setCaloriesPer(@Nullable CaloriesPerEnum caloriesPer) {
    this.caloriesPer = caloriesPer;
  }

  /** Devuelve el valor de {@code shareWithListMembers}; puede ser {@code null}. */
  public @Nullable Boolean getShareWithListMembers() {
    return shareWithListMembers;
  }

  /** Registra el campo {@code shareWithListMembers} del body. */
  public void setShareWithListMembers(@Nullable Boolean shareWithListMembers) {
    this.shareWithListMembers = shareWithListMembers;
  }

  /** Devuelve el valor de {@code shareWithFriends}; puede ser {@code null}. */
  public @Nullable Boolean getShareWithFriends() {
    return shareWithFriends;
  }

  /** Registra el campo {@code shareWithFriends} del body. */
  public void setShareWithFriends(@Nullable Boolean shareWithFriends) {
    this.shareWithFriends = shareWithFriends;
  }
}
