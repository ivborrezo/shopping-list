# Estrategia de CI/CD del monorepo ShoppingList

## 1. Propósito

Este documento es la **materialización operativa** de las decisiones
fijadas en [ADR-009](../adr/ADR-009-estrategia-de-ci-y-git-hooks.md).
Mientras el ADR captura decisiones con trade-offs irreversibles o
caros de revertir (cómo se instalan los hooks, qué solapa con qué,
cómo se gatea la fusión, cómo se ejecuta Testcontainers en CI), este
documento describe cómo se materializan esas decisiones en el
workflow YAML y en el script del hook.

Es **documentación operativa humana** (Markdown, no interpretado por
ningún programa) y **muta cada vez que el pipeline cambia de forma no
trivial**. Es coherente con la misma separación que ADR-004 y ADR-008
abrieron entre decisión de herramienta y estrategia de integración:
ajustar el grado de exigencia, el orden de steps o el caching no
reabre ADR-009.

## 2. Trigger policy

El workflow de cada servicio parte de los paths base que fija ADR-009
(Decisión 4) y añade los compartidos que su pipeline consume:

```yaml
on:
  push:
    paths:
      - <servicio>/**
      - config/checkstyle/**
      - docs/cicd/**
      - services/*/docs/api-contract.yaml
      - scripts/**
      - .github/workflows/<servicio>.yml
  workflow_dispatch:
```

El bloque muestra el conjunto completo; cada workflow declara los paths base
y los compartidos que realmente usa.

Paths base:

- `<servicio>/**` — el servicio afectado.
- `config/checkstyle/**` — ruleset compartido; un cambio puede romper
  cualquier servicio que lo use.
- `docs/cicd/**` — documentación operativa del pipeline; un cambio ahí
  puede afectar a cómo se ejecuta el workflow de cualquier servicio.
- `.github/workflows/<servicio>.yml` — self-validation: un cambio del
  propio workflow debe re-ejecutarse para validar la modificación.

Paths compartidos que añade el pipeline que los consume:

- `services/*/docs/api-contract.yaml` — contratos de los servicios de
  destino; un cambio en ellos puede alterar la cobertura o la validación
  del pipeline que los consume.
- `scripts/**` — scripts operativos del repositorio; su verificación de
  sintaxis forma parte del workflow que los usa.

El workflow `frontend.yml` declara sus propios paths: `frontend/**`,
`docs/cicd/**` y el propio `.github/workflows/frontend.yml` como base, y añade
`services/api-gateway/**`, `services/auth-service/**`,
`services/*/docs/api-contract.yaml`, `docker-compose.yml` y `.env.example`
como compartidos, además de `workflow_dispatch`. El borde y el proveedor de
identidad forman parte del escenario de las pruebas E2E, los contratos
condicionan lo que se consume a través del gateway y Compose y la plantilla
de entorno definen el sistema local que levantan las E2E. No dispara por
`config/checkstyle/**` ni por `scripts/**`, que no usa.

`workflow_dispatch` permite reproducir un run concreto desde la web
(sin push), útil para depurar un fallo puntual disparando el workflow
a mano sobre una rama o un commit.

El trigger es `on: push` (no `on: pull_request`) porque el flujo de
trabajo del proyecto es `push` periódico sin PR abierto durante el
desarrollo, con PR de cierre al fusionar. El check corre en cada push de
cada rama.

## 3. Job por servicio

Un workflow por servicio (`product-service.yml`,
`list-service.yml`, etc.), cada uno corriendo en su propio runner
aislado `ubuntu-latest` (GitHub-hosted). No se comparten runners entre
servicios en el mismo run: si un commit toca dos servicios
simultáneamente, se disparan dos workflows en runners distintos,
cada uno con su propio contenedor Testcontainers.

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
```

Sin `jobs.<id>.container:` (el job corre directamente en el runner,
no dentro de un contenedor). Sin `services:` del workflow (ver §7).

El workflow `frontend.yml` declara `permissions: contents: read` y dos jobs
en `ubuntu-latest`: `component` y `e2e`, con `e2e` dependiente de `component`
mediante `needs`. No se valida imagen Docker del frontend.

## 4. Orden de steps

El orden dentro del job sigue el principio fail-fast: las
comprobaciones baratas van primero para no gastar ciclos en
comprobaciones caras (Testcontainers, compile) si las baratas ya
fallan.

```yaml
steps:
  - uses: actions/checkout@v5
  - uses: actions/setup-java@v5
    with:
      distribution: temurin
      java-version: 21
      cache: maven
  - name: Spotless check
    run: ./services/product-service/mvnw -f services/product-service/pom.xml spotless:check
  - name: Checkstyle check
    run: ./services/product-service/mvnw -f services/product-service/pom.xml checkstyle:check
  - name: Compile
    run: ./services/product-service/mvnw -f services/product-service/pom.xml -q compile
  - name: Verify (Testcontainers)
    run: ./services/product-service/mvnw -f services/product-service/pom.xml clean verify
  - uses: docker/setup-buildx-action@v4
  - name: Docker build (valida Dockerfile)
    uses: docker/build-push-action@v7
    with:
      context: services/product-service/
      push: false
      cache-from: type=gha
      cache-to: type=gha,mode=max
```

Justificación del orden:

- **Verificación de sintaxis de scripts antes que las toolchains**: cuando
  el workflow comprueba un script operativo con `bash -n`, ese step va el
  primero: es el más barato de todos y no ejecuta el script.
- **Spotless antes que Checkstyle** (igual que en local): el formatter
  normaliza, el linter valida lo que queda. Si Spotless falla, ni
  gastamos un ciclo en Checkstyle.
- **Checkstyle antes que compile**: Checkstyle no requiere compilar
  (ruleset basado en el ruleset de Google, sin módulos que dependan de
  tipos). Fallar en Checkstyle es más barato que fallar en compile.
- **Compile antes que verify**: si el código no compila, no tiene
  sentido levantar Postgres. Compile valida tipos; verify ya
  incluye compile, pero un step de compile aislado da fail-fast
  limpio antes del paso caro.
- **Verify al final (con Testcontainers)**: lo más caro del workflow.
  Levanta un contenedor PostgreSQL efímero, aplica migraciones
  Flyway, carga el contexto de Spring, corre los tests.
- **Docker build (validación de Dockerfile)**: sin push de imagen, sin
  despliegue. Valida que el `Dockerfile` construye en cada push. Sin
  este step, regresiones del `Dockerfile` se detectarían tarde (al desplegar);
  un smoke manual verificó el
  `Dockerfile` una vez a mano, pero cualquier cambio posterior
  queda sin validación automática sin este step.

Cada step es bloqueante (no se continúa si el anterior falla). El
orden es directo: si falla Spotless, no corre Checkstyle, no compila,
no prueba, no construye imagen. Los jobs de Checkstyle y Spotless
fallan el build (no advisory) — ver §5.

### 4.1 Umbral de severidad de Checkstyle

El `pom.xml` de cada servicio Java fija `violationSeverity=error` en
`maven-checkstyle-plugin` (solo las violaciones de severity `error`
fallan el build). El `config/checkstyle/checkstyle.xml` compartido
en la raíz del monorepo es una copia física del stock
`google_checks.xml` de Checkstyle (ver ADR-004 §Decisión 3) con el root `Checker` dejando `severity=
warning` como default — lo que heredan todos los módulos que no lo
sobreescriben. Sobre ese default, varios módulos se elevan explícitamente
a `severity=error`, agrupados en los buckets siguientes según el motivo de
la elevación:

- **Bucket A — bug-prone / estructural:** reglas que
  atrapan defectos semánticos que Spotless no puede reformatear
  (`OuterTypeFilename`, `IllegalTokenText`,
  `AvoidEscapedUnicodeCharacters`, `AvoidStarImport`,
  `OneTopLevelClass`, `EmptyBlock`, `NeedBraces`,
  `MissingSwitchDefault`, `FallThrough`, `UpperEll`, `ModifierOrder`,
  `NoFinalizer`).
- **Bucket B — naming conventions:** reglas de nombres
  que Spotless no toca (`PackageName`, `TypeName`, `MemberName`,
  `ParameterName`, `LambdaParameterName`, `CatchParameterName`,
  `LocalVariableName`, `PatternVariableName`,
  `ClassTypeParameterName`, `RecordComponentName`,
  `RecordTypeParameterName`, `MethodTypeParameterName`,
  `InterfaceTypeParameterName`, `MethodName`).
- **Bucket C — javadoc:** reglas de documentación
  coherentes con la convención de javadoc del proyecto (Javadoc
  obligatorio en tipos públicos y métodos públicos ≥2 líneas).
  `NonEmptyAtclauseDescription`,
  `InvalidJavadocPosition`, `SummaryJavadoc`, `JavadocParagraph`,
  `RequireEmptyLineBeforeBlockTagGroup`, `AtclauseOrder`,
  `JavadocMethod`, `MissingJavadocMethod`, `MissingJavadocType`.

El resto de módulos del ruleset sigue como `warning` heredado
del root `Checker`: formatting cubierto por Spotless (red doble
deliberada, ADR-009 §3) y reglas subjetivas o ruidosas
(`AbbreviationAsWordInName`, `OverloadMethodsDeclarationOrder`,
`VariableDeclarationUsageDistance`, `Indentation`, `LineLength`,
etc.) que no merecen bloquear el build.

Ajustar el umbral (añadir o quitar módulos del bucket de error) no
reabre ADR-009: el ADR fija el principio ("Checkstyle debe fallar el
build, no advisory") y esta subsección es su materialización
operativa. ADR-004 delegó explícitamente la integración concreta del
grado de exigencia a este documento (§Decisión 3, "ajustar el grado
de exigencia de un gate de CI es bajo comparado con el de cambiar la
herramienta"). `list-service` heredará automáticamente el ruleset
compartido por path relativo desde su pom.

### 4.2 Workflow del frontend

`frontend.yml` lee la versión de Node de `frontend/.nvmrc` mediante
`actions/setup-node` con `node-version-file`, `cache: npm` y
`cache-dependency-path: frontend/package-lock.json`. Todos sus pasos son
bloqueantes y no hay reintentos.

El job `component` ejecuta, en orden fail-fast:

1. `npm ci` con el `package-lock.json` versionado.
2. Comprobación de Prettier (`npm run format:check`).
3. ESLint (`npm run lint`).
4. Comprobación de tipos (`npm run typecheck`, `tsc --noEmit`).
5. Tests de componente (`npm test`).
6. Build de la aplicación (`npm run build`).

El job `e2e` depende de `component` mediante `needs` y prepara el sistema
local: copia `.env.example` a `.env`, instala dependencias con `npm ci`,
levanta Compose con `docker compose up -d --build --wait` (los healthchecks
de todos los servicios deben estar sanos), instala Chromium con
`npx playwright install chromium` y ejecuta `npm run test:e2e`. En fallo
publica los artefactos de Playwright (`frontend/test-results/` y
`frontend/playwright-report/`).

## 5. Gating

### Estado actual: advisory

El check de CI arranca en modo **advisory**: se ejecuta y se ve en el
PR/commit, pero no bloquea el merge a `main`. Motivado por los
riesgos de infra anclados en el stack real (rate limit Docker Hub para
la imagen PostgreSQL, timeout de Testcontainers en runners efímeros
sin cache de imagen, inestabilidad del nombre del check durante la
iteración del workflow).

### Criterio de promoción a hard gate

**Estabilidad observada**, no tiempo calendario. Tras observar los N
primeros runs consecutivos en verde en el rango de variabilidad
esperado (sin flakiness por rate limit o timeout), se configura branch
protection en `main` con required status check:

```
Settings → Branches → Branch protection rules → main
  ☑ Require status checks to pass before merging
  Status checks: build (o el job_id estabilizado)
```

Si el pipeline sigue flaky pasado el plazo estimado, aplazar el hard
gate es correcto, no incumplimiento. El objetivo del período advisory
es estabilizar el pipeline, no cumplir un plazo.

### Deuda técnica explícita

Durante el período advisory, `main` queda temporalmente sin
protection. Para un repo portafolio con un único desarrollador el
riesgo es bajo (sin contributors externos que abran PRs). La deuda se
cierra por la auto-promoción a hard gate, no requiere ADR separado.

### Gate de quality en CI (no advisory)

Los steps de Checkstyle y Spotless en el workflow **deben fallar el
build** (no advisory), porque si CI fuera advisory se vaciaría el gate
cuando un contributor externo clone el repo sin el hook instalado.
`--no-verify` existe en Git para puentear el hook local, pero CI no se
puentea desde un commit. En el workflow del frontend todos los pasos de
`component` (Prettier, ESLint, tipos, tests y build) y el job `e2e` son
igualmente bloqueantes, y ESLint y Prettier vuelven a ejecutarse en el hook
local cuando el commit toca `frontend/`. Por eso la layer CI no es opcional
ni advisory para quality, solo lo es (temporalmente) el gate de merge hasta
estabilizar infra.

## 6. Caching

### 6.1 Maven

`actions/setup-java@v5` con `cache: maven` sobre `~/.m2/repository`,
con invalidación por hash del `pom.xml`. Sin invocar `actions/cache`
directamente: `setup-java` con `cache: maven` hace lo mismo. Salta el
download de dependencias desde Maven Central en cada run.

### 6.2 Docker BuildKit cache

El step de `docker build` del workflow usa `cache-to/cache-from: type=gha,mode=max`
para reutilizar capas del stage builder entre runs vía GitHub Actions
cache backend (límite 10 GB por repo, holgado para el monorepo).

```yaml
- name: Docker build (valida Dockerfile)
  uses: docker/build-push-action@v7
  with:
    context: services/product-service/
    push: false
    cache-from: type=gha
    cache-to: type=gha,mode=max
```

El `Dockerfile` ya incluye `# syntax=docker/dockerfile:1.4`
y `--mount=type=cache,target=/root/.m2` para el cache mount del stage
builder. Con `type=gha`, ese cache mount persiste entre runs de CI
vía el backend de GitHub Actions cache.

Próximamente, valorar cache de la imagen PostgreSQL si el
rate limit de Docker Hub se vuelve un problema (estrategia futura:
`type=registry` o pull vía ghcr.io como mirror).

### 6.3 npm

`actions/setup-node` con `cache: npm` y
`cache-dependency-path: frontend/package-lock.json` reutiliza el store de npm
entre runs; la instalación se hace con `npm ci`. La versión de Node se lee de
`frontend/.nvmrc` en todos los jobs del workflow del frontend.

## 7. Resolución Docker/Testcontainers en runner hosted

Aclaración técnica que cierra el "Docker-in-Docker en CI a vigilar"
de ADR-008.

`ubuntu-latest` (GitHub-hosted runner Linux) trae Docker pre-instalado
y corriendo en modo root. Testcontainers lanza contenedores Postgres
usando el docker.sock del runner — **no es DinD en sentido estricto**
(no hay contenedor dentro de contenedor con `--privileged`), es
"docker disponible en el runner".

Consecuencias prácticas:

- **Sin `services:` del workflow** (no se levanta Postgres como
  service container; Testcontainers levanta el suyo propio desde el
  test). La sección §4 de ADR-009 explica por qué: usar `services:`
  rompe paridad local↔CI y escala por bifurcación aditiva.
- **Sin `jobs.<id>.container:`** (el job no corre dentro de un
  contenedor).
- **Sin flags `--privileged`** en el runner. Docker está disponible
  por defecto.

Testcontainers arranca el contenedor singleton (estático por JVM/Surefire,
patrón `static final PostgreSQLContainer` + `@Container` compartido
en el JVM) con `@ServiceConnection` para wiring automático con Spring.
Los mismos tests de integración que se ejecutan en local corren
idénticos en CI, sin profile de test específico, sin overrides del
datasource en el workflow.

Los servicios sin persistencia propia no usan Testcontainers: su suite de
integración simula los destinos HTTP con WireMock y ejerce las peticiones con
WebTestClient. La resolución Docker/Testcontainers descrita aplica a los
servicios con base de datos.

## 8. Hook policy

Resumen ejecutivo de la estrategia de hooks (trade-offs y justificación
detallada en ADR-009).

### Instalación

El hook vive en `githooks/pre-commit` versionado en la raíz del
monorepo. Activación por clon:

```
git config core.hooksPath githooks
```

### Contenido del hook

Capas con dispatch por servicio:

1. Sanity bash (sub-300ms): reglas mínimas (tabuladores en `.java`/`.js`,
   CRLF no declarado, `console.log`, `.printStackTrace()`, secrets por
   typo). Pure bash sin invocar toolchains.
2. Spotless `:check` sobre el servicio Java afectado, solo si el commit
   toca ficheros bajo `<servicio>/**` con extensión `.java`.
3. Checkstyle `:check` sobre el mismo servicio Java afectado, mismo
   dispatch.
4. Dispatch frontend: si el commit incluye cualquier fichero bajo
   `frontend/` (incluidos borrados y renombrados), ejecuta ESLint y la
   comprobación de Prettier sobre todo el proyecto `frontend/` con los
   binarios locales de `frontend/node_modules`, sin descargar nada al vuelo.
   Si falta `node` en el `PATH` o faltan los binarios locales, detiene el
   commit y explica cómo activar la versión fijada en `frontend/.nvmrc` e
   instalar dependencias con `npm ci`; si ESLint o Prettier detectan
   defectos, detiene el commit. No ejecuta tests ni comprobación de tipos.
   La capa básica y el dispatch Java no cambian.

Si el commit no toca ningún servicio Java ni `frontend/`, no arranca JVM ni
la toolchain del frontend (solo sanity bash).

### Hook commit-msg (Conventional Commits)

Otro hook en `githooks/commit-msg`, activado por el mismo
`core.hooksPath githooks` de la Decisión 1 del ADR-009, sin
configuración adicional. Valida que el mensaje de commit cumple la
convención del proyecto `tipo(scope): resumen` en castellano con una
regex mínima en bash puro (sub-300ms, mismo principio "sanity bash
para lo que ni CI ni IDE cazan" del ADR-009).

Tipos válidos: `chore`, `build`, `feat`, `test`, `docs`, `ci`, `fix`,
`refactor`. Scope opcional, pero si aparece debe corresponderse con
el servicio o módulo afectado (p. ej. `(product-service)`, `(adr)`,
`(docs)`). La regex exacta y la lógica de dispatch por scope son
micro-decisiones de implementación del paso 6, no se fijan aquí.

No se valida en CI todavía: añadir commitlint al workflow arrastraría
tooling Node a la validación de commits, mismo trade-off descartado con
Husky en la Decisión 1 del ADR-009. El hook
`commit-msg` es capa suficiente hoy (un solo desarrollador;
`--no-verify` existe en Git). Revisitable si el repo adquiere
contributors externos — apuntado en §11 (Out of scope).

### Solape con CI

Spotless, Checkstyle, ESLint y Prettier están solapados con CI de forma
deliberada (red doble: `--no-verify` bypassa el hook, pero CI no). Sanity
bash es solo local (caza lo que ni CI ni IDE ven). Compile, comprobación de
tipos, tests de componente y E2E son solo CI (prohibitivos en un hook de
feedback inmediato).

### Configuración manual por clon

Tras clonar el repositorio, ejecutar una vez por clon:

```bash
# Activar githooks versionados (ADR-009, Decisión 1)
git config core.hooksPath githooks
```

Verificar que los hooks están activos:

```bash
ls githooks/
# Debe listar: pre-commit  commit-msg
```

No se automatiza con dependencias externas (Husky) para no añadir tooling
de hooks al monorepo. Coste bajo: un solo comando tras el clone, sin
dependencias adicionales.

## 9. Convención de naming de tests

Adoptada como micro-decisión de implementación (no ADR):

- **Tests unitarios:** `*Test` (p. ej. `CategoryServiceTest`,
  `UuidV7Test`).
- **Tests de integración** con Testcontainers: `*IT` (p. ej.
  `CategoryCreationIntegrationIT`).
- **Tests de componente de la interfaz:** `*.test.tsx` o `*.test.ts`.
- **Pruebas de extremo a extremo de la interfaz:** `*.spec.ts`.

Cada servicio Java declara `maven-failsafe-plugin`, de forma que `*Test`
corre con Surefire en la fase `test` y `*IT` con Failsafe en la fase
`integration-test`; ambos se ejecutan bajo `mvn verify`. En el frontend,
Vitest ejecuta los `*.test.ts(x)` y Playwright los `*.spec.ts`.

## 10. Matriz de servicios afectados

| Servicio | Lenguaje | Workflow | Contenedor en CI | Hook |
|---|---|---|---|---|
| `product-service` | Java | `product-service.yml` ✅ | Testcontainers Postgres + docker build | Dispatch Java (Maven/Spotless/Checkstyle) |
| `list-service` | Java | `list-service.yml` ✅ | Testcontainers Postgres + docker build | Dispatch Java (mismo patrón) |
| `api-gateway` | Java | `api-gateway.yml` ✅ | WireMock + docker build (sin BD en el borde) | Dispatch Java (mismo patrón) |
| `notification-service` | JS/Node.js | (fase de mensajería y notificaciones) | Sin BD propia hoy (ADR-008); re-evaluable | Pendiente de su fase |
| `frontend` | JS/TS (React) | `frontend.yml` ✅ | Sin build Docker; Compose local + Chromium (E2E) | Dispatch frontend (ESLint y Prettier locales sobre todo `frontend/`; sin tests ni tipos) |

Cómo se añaden nuevos servicios:

1. Crear `.github/workflows/<servicio>.yml` replicando el patrón del
   servicio Java existente (si es Java) o adaptando para la toolchain
   del lenguaje (si es JS).
2. Actualizar `paths` del trigger según paths del servicio + paths
   compartidos relevantes (añadir a `config/checkstyle/**` otros
   compartidos que aparezcan, p. ej. si el monorepo añade una
   config ESLint compartida en el futuro).
3. Documentar en la matriz de esta sección.

## 11. Out of scope explícito

Lo que **no** cubre esta estrategia, coherente con ADR-009:

- **CD (continuos deployment):** no hay target de despliegue todavía.
  `api-gateway`, `product-service` y `list-service` sí están integrados en
  el `docker-compose.yml` raíz para el entorno local, pero no existe un
  entorno desplegado (AWS Fargate llegaría en la fase de despliegue o posterior).
  Definir ahora si el deploy es continuo/gated/manual es especular
  sobre infraestructura inexistente. Revisitar cuando exista target de
  despliegue (AWS o equivalente).
- **Matrix cross-JDK:** el proyecto fija una única versión de Java; no
  se testea contra múltiples JDK en paralelo.
- **Self-hosted runners:** descartados por presupuesto $0 (un equipo
  gratis en GitHub Actions usa runners hosted). Re-evaluable si el
  proyecto crece y los minutos de CI se vuelven cuello de botella.
- **Cobertura de tests (coverage):** sin caso concreto que lo motive
  todavía, se aplaza sin ADR. Revisitar cuando aparezca un módulo
  crítico que justifique la inversión en tooling.
- **Smoke runtime del contenedor en CI:** `docker build` valida que el
  `Dockerfile` compila, no que el contenedor arranca y responde
  (`/actuator/health` UP, SIGTERM limpio → graceful shutdown). Un smoke
  manual verificó el runtime una vez a mano.
  Reproducirlo en CI requiere levantar el contenedor con datasource
  accesible — vía service container (contradice ADR-009, Decisión 6:
  paridad local↔CI estricta, sin `services:`) o como smoke parcial
  sin DB (no cubre el wiring real). Aplazar a la fase de despliegue / cuando exista
  CD con target de despliegue concreto, donde el smoke runtime es
  pieza natural del pipeline de CD, no del de CI puro que ADR-009
  acota.
- **Dependabot** para alertas de dependencias desactualizadas / CVEs:
  nativo de GitHub, gratuito en repositorios públicos, abre PRs
  automáticos con un `dependabot.yml` mínimo. Aplazado por la misma
  regla de timing de ADRs del proyecto que se aplicó para
  Surefire/Failsafe (ADR-009, Decisión 8): sin caso real que lo
  motive todavía (sin CVEs, sin módulo crítico que lo justifique).
  Revisitar cuando aparezca el primer CVE real o un módulo crítico
  que justifique la inversión en tooling de alertas. Que quede
  constancia de que se consideró, no de que se olvidó.

## 12. Trazabilidad

- [ADR-009 — Estrategia de CI y Git Hooks](../adr/ADR-009-estrategia-de-ci-y-git-hooks.md):
  Decisiones con trade-offs (este documento es su materialización
  operativa).
- [ADR-004 — Estándares de Desarrollo y Gobernanza](../adr/ADR-004-estandares-de-desarrollo-y-gobernanza.md):
  Fija Checkstyle + Spotless (Java) y ESLint + Prettier (JS) como
  herramientas; delegó la integración concreta en el pipeline a este
  documento.
- [ADR-008 — Testcontainers para testing de integración](../adr/ADR-008-testcontainers-para-testing-de-integracion.md):
  Fija Testcontainers + `@ServiceConnection`; delegó el "Docker-in-Docker
  en CI a vigilar" y el "gate de calidad en CI" a este documento.

## 13. Nota de actualización — build con el Maven de la imagen base

Los `Dockerfile` de los servicios Java construyen la etapa `builder` sobre
la imagen base de Maven con Eclipse Temurin fijada en cada `Dockerfile`,
que ya trae Maven, y compilan con
`mvn clean package -DskipTests`. No copian `.mvn` ni `mvnw` a la imagen y el
cache mount de BuildKit apunta solo a `/root/.m2/repository`
(`--mount=type=cache,target=/root/.m2/repository`), actualizando el target
`/root/.m2` que describe §6.2.

El motivo es un fallo de los builds en paralelo que lanza Compose: compartían
el cache mount sin `id` en `/root/.m2` y la extracción simultánea del wrapper
a esa misma ruta fallaba con `bin/mvn: not found`. La imagen base con Maven y
la caché acotada al repositorio de dependencias evitan la colisión y conservan
la caché entre builds.

El wrapper Maven sigue en el repositorio y sigue siendo el camino de ejecución
en el host, en los workflows de CI (los steps Maven de §4 siguen invocando
`mvnw`) y en el hook de pre-commit. El caching `type=gha,mode=max` de §6.2 y
el step de `docker build` que valida los `Dockerfile` no cambian.
