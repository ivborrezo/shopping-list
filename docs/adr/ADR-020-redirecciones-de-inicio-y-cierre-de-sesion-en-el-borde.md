# ADR-020: Redirecciones de inicio y cierre de sesión en el borde

## Estado

Aceptado.

## Contexto

[ADR-019](ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md) fijó
el borde como BFF de seguridad: el navegador mantiene la sesión en una cookie
`HttpOnly` y el token de acceso nunca llega al JavaScript de la aplicación. Su
contrato de errores acota las redirecciones `302` al comienzo del inicio de
sesión interactivo (`GET /oauth2/authorization/{registrationId}`) y exige que
cualquier fallo en una ruta protegida o en el callback OIDC responda
`401 Unauthorized` con `code: UNAUTHENTICATED`, nunca con una redirección.

Esa política deja dos comportamientos del navegador sin resolver cuando la
aplicación de interfaz pasa a ser el punto de entrada habitual:

- **Vuelta tras el inicio de sesión.** El callback OIDC del API Gateway crea la
  sesión, pero el navegador permanece en el callback del borde y no vuelve a la
  interfaz; si el usuario abandona o falla en el proveedor de identidad, recibe
  un `401` en JSON. La experiencia esperada es volver a la pantalla de la
  aplicación que se había pedido.
- **Cierre de sesión completo.** El cierre invalida solo la sesión de la
  aplicación; el proveedor de identidad conserva su sesión de inicio de sesión
  único y, en un dispositivo compartido, quien pulse «Iniciar sesión» después
  puede entrar sin credenciales. Cerrar también en el proveedor exige llevar el
  navegador a su dirección de cierre, pero la protección anti-CSRF del API
  Gateway exige el token en una cabecera `X-XSRF-TOKEN` y un salto de página no
  puede llevar cabeceras propias.

Ambos comportamientos amplían la política de redirecciones fijada en
[ADR-019](ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md) sin
contradecir sus garantías: la sesión sigue en una cookie `HttpOnly`, el token
de acceso sigue sin llegar al JavaScript de la interfaz, toda operación que
modifica datos —incluido el cierre de sesión— conserva la comprobación
anti-CSRF, y la configuración del origen de la interfaz se externaliza por
entorno ([ADR-018](ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md)).

## Decisiones

### Decisión 1 — El callback de inicio de sesión redirige al origen de la interfaz y la interfaz recuerda la pantalla pedida

El API Gateway configura por entorno un único origen de la interfaz (en local,
`http://localhost:5173`). Cuando el inicio de sesión termina, el callback
redirige el navegador a ese origen, tanto si la autenticación se completa como
si se abandona o falla en el proveedor de identidad. No se acepta ninguna
dirección de retorno que venga del usuario.

La interfaz recuerda en el almacenamiento de la pestaña
(`sessionStorage`) la dirección interna que se pidió antes de iniciar sesión:
la guarda justo antes de llevar el navegador al inicio de sesión y, al volver,
arranca, confirma la sesión con `GET /session` y recupera esa dirección. Si no
había pantalla pedida o la dirección no es interna, va a Listas. Solo se
admiten direcciones internas que empiecen por `/` y no por `//`; la dirección
se consume y se borra al usarse y también al cerrar sesión.

La URI de redirección del inicio de sesión permanece en el origen del API
Gateway: es el callback del borde quien crea la sesión y la cookie asociada.

### Decisión 2 — El cierre de sesión se hace en dos pasos, también en el proveedor de identidad

El cierre combina una petición desde código —que puede llevar la cabecera
anti-CSRF— y un salto de página posterior hacia el proveedor de identidad:

1. **Petición de cierre.** La interfaz llama a `POST /logout` con la cabecera
   `X-XSRF-TOKEN`. El API Gateway, mientras la sesión sigue viva, calcula la
   dirección de cierre del proveedor de identidad, invalida su propia sesión y
   responde `200` con una ruta de continuación propia de un solo uso,
   `GET /logout/continue?ticket=…`. Si la petición falla, la sesión sigue
   activa y la interfaz muestra un aviso de error de cierre.
2. **Redirección al proveedor.** La interfaz lleva el navegador a esa ruta; el
   API Gateway consume el ticket y redirige a la dirección de cierre del
   proveedor de identidad, que invalida su sesión de inicio de sesión único y
   devuelve el navegador al origen de la interfaz, donde se muestra la
   invitación sin datos del usuario.

El ticket es opaco, aleatorio y de vida corta (unos segundos): no contiene
tokens ni la dirección del proveedor de identidad. Se guarda solo en memoria
del API Gateway, por instancia, como el almacén de sesiones, y se limpia al
usarse por primera vez o al caducar. La ruta que lo consume no exige sesión;
si el ticket no existe, ya se usó o caducó, el API Gateway redirige igualmente
al origen de la interfaz.

Se prefiere cerrar sesión en el proveedor sin `id_token_hint` si Keycloak lo
admite con `client_id` y `post_logout_redirect_uri`. Si hiciera falta
incluirlo, viaja en la redirección del navegador y no lo lee el código de la
interfaz.

### Decisión 3 — Ampliación mediante un ADR nuevo, sin reabrir ADR-019

La política de [ADR-019](ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)
queda ampliada en los dos puntos anteriores: el fallo en el callback del inicio
de sesión deja de responder `401 Unauthorized` y redirige al origen configurado
de la interfaz, mientras que las rutas protegidas conservan el
`401 Unauthorized` con `code: UNAUTHENTICATED`; y el cierre de sesión lo inicia
la aplicación y redirige al proveedor de identidad. Un ADR aceptado es un
registro inmutable, por lo que no se modifica el cuerpo de
[ADR-019](ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md): esta
ampliación se documenta en un ADR nuevo que deja constancia de la contradicción
y la resuelve para las implementaciones posteriores.

La superficie expuesta del API Gateway con estas rutas se describe además en
[`services/api-gateway/docs/overview.md`](../../services/api-gateway/docs/overview.md).

## Consecuencias

### Positivas

- **Vuelta a la interfaz en cualquier desenlace.** El navegador regresa al
  origen de la aplicación tanto si el inicio de sesión se completa como si se
  abandona o falla en el proveedor, y recupera la pantalla interna que se había
  pedido.
- **Sin redirección abierta.** El API Gateway redirige a un único origen
  configurado y no acepta direcciones de retorno del usuario; la regla de
  admitir solo direcciones internas vive en la interfaz.
- **Cierre de sesión completo en dispositivos compartidos.** La sesión del
  proveedor de identidad se invalida, de modo que un siguiente intento de
  inicio de sesión exige credenciales.
- **Protección anti-CSRF y custodia del token intactas.** El cierre de sesión
  conserva la cabecera `X-XSRF-TOKEN`, y el ticket de un solo uso no contiene
  tokens ni llega a leerse desde el código de la interfaz.

### Negativas / Trade-offs aceptados

- **Un almacén efímero más en el borde.** El API Gateway guarda los tickets de
  cierre en memoria, por instancia y durante unos segundos, con el mismo
  criterio que el almacén de sesiones: no se comparte entre réplicas.
- **Fallo en el segundo paso sin aviso.** Si el salto al proveedor falla, la
  sesión de la aplicación ya está cerrada y la interfaz no puede mostrar un
  aviso de error; si el navegador vuelve al origen, muestra la invitación.
- **Cambio de contrato de `POST /logout`.** Deja de responder `204` sin cuerpo
  y pasa a responder `200` con una ruta de continuación de un solo uso.
- **Pérdida del almacenamiento de la pestaña.** Si `sessionStorage` se pierde
  entre la ida y la vuelta del inicio de sesión, el usuario cae en Listas, que
  es el comportamiento previsto cuando no había pantalla pedida.

## Alternativas consideradas

### Que el API Gateway guarde y devuelva la pantalla pedida a partir de un parámetro del cliente (descartada)

Recibir en el inicio de sesión una dirección de retorno enviada por el cliente
y redirigir a ella al terminar el callback.

**Por qué se descartó:** introduce una dirección de retorno controlada por el
usuario en el borde y abre la puerta a redirecciones abiertas. Mantener la
redirección a un único origen configurado y recordar la pantalla en el
almacenamiento de la pestaña evita ese riesgo y deja la validación de
direcciones internas en la interfaz.

### Cierre de sesión en un solo paso con salto de página a `GET /logout` (descartada)

Llevar el navegador directamente a una ruta de cierre del API Gateway que
invalide la sesión y redirija al proveedor.

**Por qué se descartó:** un salto de página no puede llevar la cabecera
`X-XSRF-TOKEN` y la petición perdería la comprobación anti-CSRF que exige toda
operación que modifica datos.

### Cierre de sesión en un solo paso con un formulario oculto y el token (descartada)

Enviar desde la interfaz un formulario oculto con el token anti-CSRF hacia la
ruta de cierre del API Gateway.

**Por qué se descartó:** obliga a construir y ocultar un formulario solo para
transportar el token y complica el manejo del error de cierre. La petición
desde código seguida de un salto de página conserva la cabecera anti-CSRF y
permite avisar si el primer paso falla.

### Documentar los cambios solo en la documentación del API Gateway (descartada)

Dejar `ADR-019` sin tocar y recoger las nuevas redirecciones únicamente en la
ficha del API Gateway.

**Por qué se descartó:** la ficha del servicio describe su superficie, no
justifica decisiones de arquitectura ni resuelve la contradicción con la
política de redirecciones de un ADR aceptado. El ADR nuevo deja la
justificación y el trade-off en el registro de decisiones.

### Añadir una nota aditiva a `ADR-019` (descartada)

Ampliar la política de redirecciones con una nota añadida al final del ADR
existente, sin crear uno nuevo.

**Por qué se descartó:** la nota aditiva sirve para corregir o contextualizar
afirmaciones caducadas, no para introducir una decisión nueva con sus propias
alternativas y consecuencias. Un ADR nuevo mantiene el registro de `ADR-019`
intacto y da a la ampliación autonomía propia.

## Documentación relacionada

- **[ADR-014](ADR-014-estrategia-de-manejo-de-errores.md)** — el contrato
  `ProblemDetail` RFC 9457 con extensión `code` que recoge el error de
  autenticación de la política ampliada.
- **[ADR-017](ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md)** — el
  borde propio sobre el que se aplican las redirecciones y el ticket de cierre.
- **[ADR-018](ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md)** —
  la configuración externalizada por la que se fija el origen de la interfaz en
  cada entorno.
- **[ADR-019](ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)** — la
  política de redirecciones y el modelo de sesión y cierre de sesión que este
  ADR amplía sin modificar.
- **[Ficha de `api-gateway`](../../services/api-gateway/docs/overview.md)** —
  la superficie expuesta del borde donde se describen las rutas.
