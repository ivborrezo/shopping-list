# Política de testing

- **TDD** como política por defecto: los tests se escriben antes del código
  de implementación, para toda funcionalidad nueva con lógica de negocio.
- Toda tarea de implementación incluye sus tests; una tarea sin tests
  requiere petición explícita (ej. un spike).

## Mínimo exigido

Cada endpoint o método público relevante tiene al menos un test de caso
feliz y un test de caso de error.

## Naming

- Tests unitarios: sufijo `*Test` (`*Test.java`).
- Tests de integración: sufijo `*IT` (`*IT.java`).
- Tests de componente de la interfaz: `*.test.tsx` o `*.test.ts`.
- Pruebas de extremo a extremo de la interfaz: `*.spec.ts`.

La convención es independiente del lenguaje. En **Java**, el sufijo además
determina la fase de ejecución: `*Test` corre con Surefire en la fase
`test`, y `*IT` con Failsafe en la fase `integration-test`. En la interfaz,
Vitest ejecuta los `*.test.ts(x)` y Playwright los `*.spec.ts`.

## Stack por lenguaje

### Java

- **JUnit 5** como motor de tests.
- **Mockito** para tests unitarios con dependencias mockeadas.
- **AssertJ** para aserciones fluidas.
- **Testcontainers** (PostgreSQL real vía Docker) para tests de
  integración — nunca H2 ni bases de datos en memoria.
- **WireMock + WebTestClient** para tests de integración de servicios sin
  persistencia propia: simulan los destinos HTTP en lugar de levantar una
  base de datos. La regla de «nunca H2 ni bases de datos en memoria» sigue
  vigente para los servicios con persistencia.
- **Spring Boot Test + MockMvc** para tests de controllers, verificados
  contra el `api-contract.yaml` correspondiente (Design-First).

### JavaScript y React

#### Pruebas de componente

- **Vitest** como ejecutor, configurado en `frontend/vite.config.ts` con
  entorno **jsdom**; `npm test` ejecuta `vitest run`.
- **React Testing Library** con **`@testing-library/jest-dom`** y
  **`@testing-library/user-event`**; `frontend/src/test/setup.ts` importa
  `jest-dom` e inicializa i18n, y `user-event` se usa por test con
  `userEvent.setup()`.
- **`axe-core`** mediante un helper propio (`frontend/src/test/a11y.ts`) que
  desactiva las reglas dependientes del layout (como `color-contrast`).
- Los ficheros se colocan junto al código que prueban con el sufijo
  `*.test.tsx` o `*.test.ts`.
- Montaje por ruta real con `createMemoryRouter` y la tabla de rutas
  exportada (`frontend/src/app/router.tsx`), con los proveedores reales
  (`frontend/src/test/renderWithProviders.tsx`) y `fetch` simulado con
  fixtures tipadas en `frontend/src/test/fixtures/`.
- Los textos visibles se afirman en el idioma activo de las pruebas (`es`,
  inicializado en el setup) a partir de las claves de internacionalización;
  la paridad de claves entre los tres idiomas se comprueba en `src/i18n`.
- Las pruebas de componente cubren estados de carga, vacío y error, avisos
  por código de error, validación, paridad de claves y el número exacto de
  peticiones; el análisis automático de accesibilidad y los recorridos con
  teclado se aplican a los componentes críticos (menú, diálogos, formularios
  y divisor de comprados).

#### Pruebas de extremo a extremo

- **Playwright Test** en `frontend/e2e/` con ficheros `*.spec.ts` y
  `npm run test:e2e`; la configuración está en
  `frontend/playwright.config.ts`, con `baseURL` `http://localhost:5173`.
- Chromium es el navegador configurado para CI; añadir otros navegadores en
  local es opcional mediante proyectos de Playwright.
- Trazas y capturas solo en fallo, sin reintentos y ejecución en serie.
- Los escenarios usan datos únicos por prueba (correos generados para
  cuentas nuevas) y usuarios nuevos para verificar los estados vacíos; los
  helpers de autenticación y de Mailpit viven en `frontend/e2e/helpers/`.
- Las pruebas no ejecutan `docker compose down -v`, que eliminaría los
  volúmenes y las bases de datos locales.

#### CI y comprobaciones manuales

- El workflow `frontend.yml` tiene un job de componente (`component`:
  Prettier, ESLint, `tsc --noEmit`, tests y build) y un job de E2E (`e2e`)
  con `needs` del anterior (Compose levantado con healthchecks, Chromium y
  Playwright con artefactos solo en fallo). El hook de pre-commit no ejecuta
  tests.
- Lo que no tiene test automatizado (hook de pre-commit, workflow de CI,
  documentación y pasada manual con lector de pantalla) se verifica
  manualmente en cada cambio que lo afecta.

Referencia: [ADR-010](../adr/ADR-010-politica-de-testing-tdd-vs-test-after.md).
