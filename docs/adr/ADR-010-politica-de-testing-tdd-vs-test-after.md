# ADR-010: Política de Testing (TDD vs. test-after)

## Estado

Aceptado

## Contexto

Hasta introducir la primera lógica de negocio no trivial, el proyecto
no había escrito código que justificara decidir una política de
testing. El scaffold inicial de directorios y configuración y el
walking skeleton (`GET /categories` sin i18n) escribieron el código de
implementación antes que los tests (test-after), y era suficiente para
el propósito de esos hitos: validar que el wiring
de Spring, el contenedor PostgreSQL, las migraciones Flyway y el
pipeline de CI funcionaban juntos.

La internacionalización del catálogo introduce la primera lógica de negocio
no trivial del proyecto: resolución de la cabecera `Accept-Language`
con fallback a inglés, validaciones en dos capas (controller y
servicio), y el primer endpoint de escritura (`POST /categories`). En
este punto la decisión sobre cómo y cuándo escribir tests ya no es
especulativa: hay casos concretos de lógica de negocio que se prestan a
ser testeados antes de implementarse (ej. el método `resolveName` que
busca una traducción en un `Set<CategoryTranslation>` con fallback a
inglés) y flujos E2E que requieren tests de integración (ej.
`POST /categories` con validación y mensajes de error).

El proyecto ya fija en [ADR-008](ADR-008-testcontainers-para-testing-de-integracion.md)
la herramienta de integración (Testcontainers con PostgreSQL real) y en
[ADR-009](ADR-009-estrategia-de-ci-y-git-hooks.md) la estrategia de CI
y la convención de naming de tests (`*Test` / `*IT` /
`*IntegrationTest`). La política de testing del proyecto
([`docs/contributing/testing.md`](../contributing/testing.md)) ya exige
tests como parte de cada entregable, con mínimo de caso feliz y caso de
error por endpoint. Lo que ninguno de esos documentos fija es el
**cuándo** (antes o después del código) ni el **cómo** (qué tipo de
test para qué caso).

Este ADR cierra ese vacío. Se redacta en este momento, no antes ni
después: antes habría sido especular sobre algo no
implementado; después habría sido una decisión tomada de
facto sin documentar. La primera tarea que implique
escribir tests (test de `resolveName`, test de integración de
`POST /categories`) se convierte en el primer ejercicio real de esta
política.

## Decisiones

### Decisión 1 — TDD como política por defecto

TDD (test-first) es la política por defecto para toda funcionalidad
nueva con lógica de negocio en los servicios Spring del monorepo. Los
tests se escriben **antes** del código de implementación (fase Red), el
código se escribe para hacerlos pasar (fase Green), y luego se
refactoriza con la red de seguridad de los tests (fase Refactor).

**Alcance:** servicios Spring con lógica de negocio (`product-service`,
`list-service`). No aplica a `notification-service` (Node.js)
en este momento: la política de testing para ese servicio se decidirá
cuando llegue su implementación (fase de mensajería y notificaciones).

**Motivación:** dos razones concretas, ancladas en el contexto real del
proyecto:

- Contrato ejecutable verificable automáticamente: los tests
  escritos antes del código actúan como especificación ejecutable de lo
  que el código debe hacer. Sin tests previos, la única validación
  posible es la revisión manual; con tests previos, la validación es
  automática y repetible, y cualquier desviación del comportamiento
  esperado se detecta en el momento.
- **Portafolio técnico demostrable:** uno de los propósitos explícitos
  del proyecto es servir como evidencia de competencias de ingeniería.
  Un historial de commits que refleje el ciclo Red-Green-Refactor es
  una señal más fuerte que un historial donde los tests siempre aparecen
  en el mismo commit que el código.

**Qué NO dice esta decisión:**

- No prescribe cobertura mínima. Esa métrica se decidirá cuando haya
  datos reales de cobertura sobre un volumen representativo de código;
  fijar un porcentaje ahora sería arbitrario.
- No cambia lo que ya exige la política de testing del proyecto: los tests siguen
  siendo parte del entregable de cada tarea. Este ADR añade el *cuándo*
  (antes del código), no sustituye el *qué* (tests obligatorios).
- No obliga a reescribir tests de código existente. El scaffold y el
  walking skeleton de `product-service` fueron test-after y se respetan tal cual. La
  política TDD aplica hacia adelante, no retroactivamente.

### Decisión 2 — Tipos de test y su ámbito

> **Resolución posterior:** la convención de naming de esta decisión quedó en
> `*Test`/`*IT`; ver [Resolución posterior](#resolución-posterior) al final del documento.

Se definen dos tipos de test que coexisten, no compiten:

**Test unitario (Mockito, sin Spring):** para lógica de negocio aislada
y testeable sin dependencias externas. El test no levanta contexto de
Spring, no arranca PostgreSQL, no requiere Testcontainers. Ejemplo
concreto: el método `resolveName(Category, Locale)` que busca una
traducción en un `Set<CategoryTranslation>` con fallback a inglés.

**Test de integración (MockMvc + Testcontainers):** para flujos E2E que
atraviesan todas las capas (controller, servicio, repositorio,
PostgreSQL). El test levanta el contexto de Spring completo, arranca un
contenedor PostgreSQL efímero con Testcontainers, aplica las
migraciones Flyway, y verifica el comportamiento contra la API HTTP.
Ejemplo concreto: `POST /categories` con validación y mensajes de error,
donde interesa probar que Spring
`AcceptHeaderLocaleResolver`, nuestro `CategoryService`, las
validaciones de Jakarta Bean Validation y las traducciones en BD
funcionan juntos.

**Ambos tipos coexisten:** un método con lógica de negocio relevante se
testea unitariamente con Mockito y además se cubre indirectamente en
los tests de integración E2E. La pirámide de testing se respeta: muchos
unitarios (rápidos, aislados, feedback en milisegundos), pocos de
integración (lentos, cobertura amplia, feedback en segundos).

**Regla de decisión pragmática:**

- Si el método tiene lógica de decisión (if/else, streams con filter,
  excepciones): test unitario.
- Si el flujo involucra Spring wiring, HTTP, BD, o configuración: test
  de integración.
- Si es mapeo trivial entidad-DTO sin lógica: no justifica test
  unitario propio; se cubre en integración.

**Convención de naming:** los tests unitarios se nombran `*Test`, los
de integración con Testcontainers `*IT` o `*IntegrationTest`. Esta
convención fue adoptada como micro-decisión en ADR-009 Decisión 8 y se
confirma aquí sin reabrir aquel ADR. La convención prepara la futura
separación de plugins Surefire/Failsafe sin migración de nombres.

### Decisión 3 — Excepciones legítimas al TDD

TDD es el default, pero no es dogma. Se reconocen estas excepciones:

- **(a) Walking skeleton / scaffold:** cuando la forma final de las
  clases no se conoce de antemano y emerge incrementalmente (ej. el
  walking skeleton de `product-service`). Escribir tests antes habría sido
  especular sobre una estructura de clases que aún no estaba definida.
- **(b) CRUD sin lógica de negocio:** mapeo entidad-DTO, endpoints que
  solo delegan en el servicio sin transformación ni validación más allá
  de la que ofrece el framework (Jakarta Bean Validation básica sin
  lógica custom). Tests after.
- **(c) Cambios de build / infraestructura:** `pom.xml`, `Dockerfile`,
  `docker-compose.yml`, workflows de CI. Estos artefactos se validan
  por construcción (el build falla o no), no mediante tests unitarios
  escritos antes.

Toda excepción debe declararse **antes** de empezar la implementación:

- Si la excepción afecta a una unidad de trabajo completa: se documenta en el plan de
  esa unidad de trabajo.
- Si la excepción afecta a un paso concreto dentro de una unidad de trabajo que por
  lo demás sigue TDD: se indica en el paso correspondiente.

No hace falta un ADR por cada excepción; basta con que quede registrada
en el historial del chat y en el commit message del paso.

### Decisión 4 — Separación Surefire/Failsafe (no aplica hoy)

> **Resolución posterior:** el criterio de revisita compartido con
> [ADR-009, Decisión 8](ADR-009-estrategia-de-ci-y-git-hooks.md) se cumplió; la
> separación Surefire/Failsafe ya está aplicada (ver la "Resolución posterior" de ese ADR).

Se confirma la Decisión 8 de
[ADR-009](ADR-009-estrategia-de-ci-y-git-hooks.md): la separación
Surefire/Failsafe está fuera de alcance mientras no existan tests
unitarios aislables que se vean penalizados por el arranque del
contenedor Testcontainers. La convención de naming de la Decisión 2
(`*Test` / `*IT` / `*IntegrationTest`) prepara el terreno para una
migración trivial cuando llegue el momento. No se reabre ADR-009.

## Consecuencias

### Positivas

- Contrato ejecutable verificable automáticamente: los tests
  escritos antes del código actúan como especificación ejecutable del
  comportamiento esperado, permitiendo una validación automática y
  repetible que complementa la revisión manual.
- **Documentación ejecutable del contrato:** un test unitario de
  `resolveName` que cubre los casos "traducción existe en euskera",
  "traducción no existe, fallback a inglés" y "ni euskera ni inglés,
  fallback al primer idioma disponible" documenta el comportamiento
  esperado de forma más precisa y mantenible que un comentario o un
  Javadoc.
- **Reducción de rework:** el ciclo Red-Green-Refactor fuerza a definir
  qué debe hacer el código antes de escribirlo, lo que reduce la
  probabilidad de implementar algo que luego no encaja y hay que
  reescribir.
- **Coherencia con el objetivo de portafolio:** un proyecto que
  demuestra TDD en su historial de commits es una señal de madurez de
  ingeniería más fuerte que un proyecto con tests post-hoc.

### Negativas / Trade-offs aceptados

- **Mayor tiempo inicial por slice:** escribir el test antes que el
  código añade una fase explícita que no existía en test-after. En un
  slice pequeño (ej. un método de 20 líneas) la diferencia es marginal;
  en un flujo E2E puede ser significativa. Se asume como coste de
  calidad.
- **Riesgo de sobre-especificación en tests:** si el test acopla
  demasiado a detalles de implementación (ej. verificar que se llama a
  un método concreto de un mock en vez de verificar el resultado), el
  test se vuelve frágil y penaliza la refactorización. La mitigación
  está en la disciplina del autor al escribir los tests, no en la
  herramienta.
- **Fricción en lógica delegada a frameworks:** hay comportamientos
  cuyo valor real está en la integración con el framework (ej. que
  `@Valid` dispare la validación de Jakarta Bean Validation), no en la
  lógica aislada. Testear eso unitariamente con mocks no añade valor
  real. La regla de decisión de la Decisión 2 (lógica de decisión ->
  unitario; wiring -> integración) mitiga este riesgo.

## Alternativas consideradas

### Test-after uniforme (descartada)

Escribir todos los tests después del código de implementación, como se
hizo en el scaffold y el walking skeleton.

**Por qué se descartó:** más rápido inicialmente (no hay fase Red
explícita), pero el código se escribe sin un contrato ejecutable previo
que defina el comportamiento esperado, y no demuestra TDD en el
historial de commits del portafolio. Para el scaffold y el walking
skeleton era la opción correcta (no había lógica que testear); a partir de la
primera lógica de negocio, TDD aporta valor real.

### TDD dogmático sin excepciones (descartada)

Aplicar TDD a cada línea de código del proyecto, sin admitir
excepciones.

**Por qué se descartó:** genera fricción innecesaria en walking
skeletons y scaffolds, donde la forma de las clases no se conoce de
antemano y emerge incrementalmente. Escribir tests antes en ese
contexto es especular sobre una estructura que cambiará, lo que genera
rewrite de tests sin valor. Las excepciones documentadas de la Decisión
3 reconocen esta realidad sin diluir la política general.

### Solo tests de integración, sin unitarios (descartada)

Cubrir toda la lógica de negocio exclusivamente mediante tests de
integración con Testcontainers + MockMvc.

**Por qué se descartó:** lentos (arranque de contenedor PostgreSQL por
clase de test), frágiles (un fallo de infraestructura rompe tests de
lógica no relacionada), y no aislan la lógica de negocio del wiring de
Spring. Incumple la pirámide de testing y convierte el feedback de los
tests en un ciclo de segundos en vez de milisegundos.

### Solo tests unitarios, sin integración (descartada)

Testear toda la lógica unitariamente con Mockito y asumir que el wiring
de Spring funciona.

**Por qué se descartó:** no prueba que las capas funcionan juntas
(controller, servicio, repositorio, PostgreSQL). Un test unitario de
`CategoryService` con el repositorio mockeado no detecta que una query
JPQL es sintácticamente incorrecta o que una constraint de BD rechaza
un valor que el servicio considera válido. Genera falsa confianza.

### BDD / Cucumber (descartada)

Añadir una capa de especificaciones en lenguaje natural (Gherkin)
ejecutables vía Cucumber sobre los tests de integración.

**Por qué se descartó:** añade una capa de abstracción y tooling
(Cucumber JVM, ficheros `.feature`, glue code) que no se justifica con
un único desarrollador y sin stakeholder no técnico que lea los tests.
El valor de BDD aparece cuando hay un Product Owner o QA que escribe o
valida las especificaciones en Gherkin; en un proyecto individual, el
coste de mantener dos representaciones del mismo test (la feature en
Gherkin y el código Java que la implementa) supera el beneficio.

## Documentación relacionada

- **Política de testing del proyecto
  ([`docs/contributing/testing.md`](../contributing/testing.md)):** ya
  exige tests como parte de cada entregable, con un mínimo de caso feliz
  y caso de error por endpoint o método público relevante, y fija el
  stack de testing (JUnit 5, Mockito, AssertJ, Testcontainers,
  MockMvc). Este ADR añade el *cuándo* (TDD: tests antes del código) y
  el *cómo* (qué tipo de test para qué caso: Decisión 2), sin sustituir
  lo ya exigido por esa política.
- **[ADR-008](ADR-008-testcontainers-para-testing-de-integracion.md):**
  fija Testcontainers con módulo PostgreSQL como herramienta de
  integración y `@ServiceConnection` como patrón de wiring. Este ADR
  asume esa decisión y especifica en la Decisión 2 cuándo usar
  Testcontainers (flujos E2E con Spring wiring, HTTP, BD) vs Mockito
  (lógica aislada sin dependencias externas).
- **[ADR-009](ADR-009-estrategia-de-ci-y-git-hooks.md):** su Decisión 8
  deja la separación Surefire/Failsafe fuera de alcance con criterio de
  revisita, y adopta la convención de naming `*Test` / `*IT` /
  `*IntegrationTest`. Este ADR confirma ambas sin reabrirlas
  (Decisiones 2 y 4). La materialización operativa en
  `docs/cicd/cicd-strategy.md` no se ve afectada por este ADR.

## Resolución posterior

La convención de naming que la Decisión 2 contemplaba como alternativa
cerró finalmente en `*Test` para los tests unitarios y `*IT` para los de
integración, en el momento de configurar Failsafe y unificar el sufijo.
La forma `*IntegrationTest` que la decisión citaba dejó de usarse: el
propio sufijo determina la fase de ejecución, de modo que la clase de
integración se renombró a la convención `*IT`.

La convención operativa de nombrado y ejecución vive en
[`docs/contributing/testing.md`](../contributing/testing.md).

Esta resolución afecta únicamente a la convención de naming de la
Decisión 2; el resto de decisiones del ADR no se ven alteradas por ella y
la decisión se conserva sin reescribir como registro del estado en que se
redactó.
