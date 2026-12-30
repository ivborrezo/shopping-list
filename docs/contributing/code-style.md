# Estilo de código y linters

- **Java**: Checkstyle como linter (ruleset Google Java Style en
  [`config/checkstyle/checkstyle.xml`](../../config/checkstyle/checkstyle.xml))
  y Spotless (Google Java Format) como formatter.
- **JavaScript y React**: ESLint como linter y Prettier como formatter; sus
  convenciones están en la sección [JavaScript y React](#javascript-y-react).

## Javadocs

- Se redactan **en español**, según el estándar Oracle/Sun alineado con
  Google Java Style §7.
- Todo tipo público/protected y todo método público de 2 o más líneas
  lleva Javadoc.
- Reglas: la primera frase es el *summary*; los tags van en orden
  `@param → @return → @throws → @deprecated`; párrafos adicionales con
  `<p>`; referencias inline con `{@link}`/`{@code}`.
- Estilo **definitivo**: describen el contrato actual como si fuera su
  forma final, sin menciones a features futuros.
- `package-info.java` documenta cada paquete.

## Nulabilidad

- Set de anotaciones: JSpecify (`org.jspecify:jspecify`), neutro al IDE. La
  versión la gestiona el BOM de Spring Boot.
- Cada paquete de `main` con código se marca con `@NullMarked` en su
  `package-info.java`: todo tipo es non-null por defecto y solo lo
  explícitamente `@Nullable` admite `null`. `@NullMarked` no se propaga a los
  subpaquetes, así que cada paquete por capa (`entity/`, `repository/`,
  `service/`, `dto/`, `controller/`) lleva también su `package-info.java`.
- Se anota `@Nullable` solo la superficie realmente nulable: columnas de BD sin
  `nullable = false`, `getId()` de entidades sin persistir, campos opcionales de
  DTOs, retornos y variables que pueden ser `null`.
- Los `@NotNull`/`@NotBlank`/`@Size` de Bean Validation no se duplican con
  JSpecify: son capas distintas (validación en runtime vs. análisis estático).
- El código de test no se anota.
- Al crear un paquete nuevo en `main`, crear también su `package-info.java` con
  `@NullMarked`.
- En un record, se anota el componente (`@Nullable String x`), lo que cubre el
  campo, el accessor y el constructor.
- En entidades JPA con id autogenerado (`@GeneratedValue`), `getId()` es
  `@Nullable` (no existe antes del `persist`); las columnas con `nullable = false`
  son non-null.
- Los avisos `unchecked conversion` que cruzan librerías no anotadas (el JDK,
  AssertJ) se silencian localmente en JDT con
  `org.eclipse.jdt.core.compiler.problem.nullUncheckedConversion=ignore` en
  el `.settings/org.eclipse.jdt.core.prefs` del proyecto (p. ej.
  `services/product-service/.settings/org.eclipse.jdt.core.prefs`; no
  versionado; el proyecto sigue
  IDE-neutral). El análisis de nulabilidad permanece activo para los avisos
  accionables.

Referencia: [ADR-015](../adr/ADR-015-estrategia-de-nulabilidad-con-jspecify.md).

## Identificadores

- `id`: PK interna (`BIGINT`, subrogada); no cruza la frontera (ni API, ni
  eventos, ni errores).
- `public_id` (columna) / `publicId` (campo JPA): identificador externo
  estable, UUID único e inmutable, generado en la aplicación (UUID v7 vía
  `common/UuidV7`) en un `@PrePersist`; en las filas históricas (backfill) es
  v4. En la entidad el campo es `@Nullable` (se asigna en `@PrePersist`, como
  `getId()`), aunque la columna sea `nullable = false`.
- En el contrato HTTP el identificador externo se expone como `id` (UUID
  string).
- Las FKs internas siguen en `Long`; el UUID se resuelve a `Long` en la
  frontera.

Referencia: [ADR-016](../adr/ADR-016-estrategia-de-identificadores-publicos.md).

## Inyección de dependencias

Siempre **por constructor**. Nunca field injection (`@Autowired` en
campo) ni method injection.

Referencia: [ADR-004](../adr/ADR-004-estandares-de-desarrollo-y-gobernanza.md).

## JavaScript y React

### Estructura del proyecto

El frontend vive en `frontend/` y su código en `frontend/src/`:

- `app/`: router, proveedores de la aplicación y armazón (`AppShell`,
  sesión y layout).
- `api/`: cliente HTTP, módulos de cada recurso, tipos y hooks de datos.
- `i18n/`: configuración de internacionalización y locales en español,
  inglés y euskera.
- `components/`: componentes reutilizables sin lógica de dominio.
- `features/`: pantallas y lógica agrupadas por dominio (`session`, `lists`,
  `catalog`, `own-products`).
- `test/`: configuración de pruebas, helpers y fixtures tipadas.

Las pruebas de extremo a extremo viven en `frontend/e2e/`.

### TypeScript

- TypeScript en modo estricto (`strict` y comprobaciones adicionales de
  variables, parámetros y accesos indexados en `frontend/tsconfig.json`); el
  tipado se comprueba con `npm run typecheck` (`tsc --noEmit`).
- Sin `any` implícito ni casts innecesarios; los datos externos se validan o
  estrechan antes de usarlos.

### ESLint y Prettier

- Configuración en `frontend/eslint.config.js` y `frontend/.prettierrc.json`.
- ESLint: configuración recomendada para TypeScript, reglas recomendadas de
  React y de sus hooks y la regla `no-console` como error en `.ts` y `.tsx`
  (no quedan trazas de consola en el código).
- Comandos: `npm run lint`, `npm run format:check` y `npm run format`.
- Las versiones de las dependencias están fijadas de forma exacta en
  `frontend/package.json` y `frontend/package-lock.json` está versionado; la
  instalación reproducible se hace con `npm ci`.

### Componentes, estado y estilos

- Componentes funcionales con hooks; la lógica reutilizable se extrae a hooks
  propios (`use…`).
- Estado compartido mediante `Context` con `useReducer`, sin librería de
  estado externa.
- Estilos con Tailwind CSS cargado desde `frontend/src/index.css`; los tokens
  de diseño se declaran en el bloque `@theme`.

### Formularios, accesibilidad e internacionalización

- Formularios con React Hook Form y validación con esquemas Zod; los mensajes
  de validación se muestran por clave de internacionalización.
- Diálogos con el elemento nativo `<dialog>` (apertura con `showModal` y
  gestión del foco); los avisos y resultados dinámicos se anuncian en regiones
  `aria-live`.
- Todos los textos visibles se obtienen de las claves de i18n en español,
  inglés y euskera.

### Commits

Los commits que afectan al frontend usan el scope `frontend` (ver
[Estilo de commits](commits.md)).
