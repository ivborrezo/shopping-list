package dev.ivborrezo.shoppinglist.product.service.product.dto;

import dev.ivborrezo.shoppinglist.product.service.common.CaloriesPerEnum;
import dev.ivborrezo.shoppinglist.product.service.common.UnitEnum;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * Petición de edición parcial de un producto de usuario del catálogo personal.
 *
 * <p>Cada campo recuerda si venía presente en el body: Jackson invoca el setter tanto con valor
 * como con {@code null} y no lo invoca si el campo falta. Así el servicio distingue un campo
 * ausente (no se toca) de uno presente con {@code null} (se vacía en {@code description}, {@code
 * categoryId} y {@code calories}, y se rechaza con {@code VALIDATION_FAILED} en {@code name},
 * {@code defaultUnit} y {@code caloriesPer}) y de uno presente con valor (se actualiza). El
 * propietario se obtiene del usuario autenticado y se verifica contra el almacenado, sin formar
 * parte de la petición. {@code basedOnBaseId} es un campo inmutable de trazabilidad histórica que
 * se ignora si se envía.
 */
public class UpdateUserProductRequest {

  @Size(max = 128)
  private @Nullable String name;

  private boolean namePresent;

  private @Nullable String description;
  private boolean descriptionPresent;

  private @Nullable UUID categoryId;
  private boolean categoryIdPresent;

  private @Nullable UUID basedOnBaseId;

  private @Nullable UnitEnum defaultUnit;
  private boolean defaultUnitPresent;

  private @Nullable Integer calories;
  private boolean caloriesPresent;

  private @Nullable CaloriesPerEnum caloriesPer;
  private boolean caloriesPerPresent;

  private @Nullable Boolean shareWithListMembers;
  private boolean shareWithListMembersPresent;

  private @Nullable Boolean shareWithFriends;
  private boolean shareWithFriendsPresent;

  private @Nullable Boolean isActive;
  private boolean isActivePresent;

  /** Indica si el campo {@code name} venía presente en el body. */
  public boolean hasName() {
    return namePresent;
  }

  /**
   * Devuelve el valor de {@code name}; puede ser {@code null} si venía presente con {@code null}.
   */
  public @Nullable String getName() {
    return name;
  }

  /** Registra el campo {@code name} del body como presente. */
  public void setName(@Nullable String name) {
    this.name = name;
    this.namePresent = true;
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

  /** Devuelve el valor de {@code basedOnBaseId}, campo inmutable que se ignora en la edición. */
  public @Nullable UUID getBasedOnBaseId() {
    return basedOnBaseId;
  }

  /** Registra el campo inmutable {@code basedOnBaseId} si llega en el body. */
  public void setBasedOnBaseId(@Nullable UUID basedOnBaseId) {
    this.basedOnBaseId = basedOnBaseId;
  }

  /** Indica si el campo {@code defaultUnit} venía presente en el body. */
  public boolean hasDefaultUnit() {
    return defaultUnitPresent;
  }

  /** Devuelve el valor de {@code defaultUnit}; puede ser {@code null}. */
  public @Nullable UnitEnum getDefaultUnit() {
    return defaultUnit;
  }

  /** Registra el campo {@code defaultUnit} del body como presente. */
  public void setDefaultUnit(@Nullable UnitEnum defaultUnit) {
    this.defaultUnit = defaultUnit;
    this.defaultUnitPresent = true;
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

  /** Indica si el campo {@code caloriesPer} venía presente en el body. */
  public boolean hasCaloriesPer() {
    return caloriesPerPresent;
  }

  /** Devuelve el valor de {@code caloriesPer}; puede ser {@code null}. */
  public @Nullable CaloriesPerEnum getCaloriesPer() {
    return caloriesPer;
  }

  /** Registra el campo {@code caloriesPer} del body como presente. */
  public void setCaloriesPer(@Nullable CaloriesPerEnum caloriesPer) {
    this.caloriesPer = caloriesPer;
    this.caloriesPerPresent = true;
  }

  /** Indica si el campo {@code shareWithListMembers} venía presente en el body. */
  public boolean hasShareWithListMembers() {
    return shareWithListMembersPresent;
  }

  /** Devuelve el valor de {@code shareWithListMembers}; puede ser {@code null}. */
  public @Nullable Boolean getShareWithListMembers() {
    return shareWithListMembers;
  }

  /** Registra el campo {@code shareWithListMembers} del body como presente. */
  public void setShareWithListMembers(@Nullable Boolean shareWithListMembers) {
    this.shareWithListMembers = shareWithListMembers;
    this.shareWithListMembersPresent = true;
  }

  /** Indica si el campo {@code shareWithFriends} venía presente en el body. */
  public boolean hasShareWithFriends() {
    return shareWithFriendsPresent;
  }

  /** Devuelve el valor de {@code shareWithFriends}; puede ser {@code null}. */
  public @Nullable Boolean getShareWithFriends() {
    return shareWithFriends;
  }

  /** Registra el campo {@code shareWithFriends} del body como presente. */
  public void setShareWithFriends(@Nullable Boolean shareWithFriends) {
    this.shareWithFriends = shareWithFriends;
    this.shareWithFriendsPresent = true;
  }

  /** Indica si el campo {@code isActive} venía presente en el body. */
  public boolean hasIsActive() {
    return isActivePresent;
  }

  /** Devuelve el valor de {@code isActive}; puede ser {@code null}. */
  public @Nullable Boolean getIsActive() {
    return isActive;
  }

  /** Registra el campo {@code isActive} del body como presente. */
  public void setIsActive(@Nullable Boolean isActive) {
    this.isActive = isActive;
    this.isActivePresent = true;
  }
}
