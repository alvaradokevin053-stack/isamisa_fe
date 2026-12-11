# Despliegue de G.I. ISAMISA con Docker

## Despliegue automático desde la rama `prod`

En cada push a `prod`, el repositorio correspondiente publica su imagen en GHCR y actualiza ese componente por SSH. Los pushes a `main` solo publican imágenes. Cada workflow usa su propio `GITHUB_TOKEN` para transferir al servidor la imagen de su repositorio. GitHub Actions ejecuta estos trabajos en runners hospedados.

### Preparar GitHub

1. En ambos repositorios, define `SSH_HOST` y `SSH_USER` como variables en **Settings → Secrets and variables → Actions**. Usa el nombre DNS o IPv4 sin puerto para `SSH_HOST`. El workflow se conecta por el puerto SSH 22.
2. Guarda `SSH_PRIVATE_KEY` como secreto de Actions en ambos repositorios. Usa una clave de despliegue que pueda autenticarse sin pedir una contraseña interactiva.
3. Define `SSH_KNOWN_HOSTS` en ambos repositorios como variable de Actions. Copia la entrada de `known_hosts` correspondiente al servidor y verifica su huella con el administrador antes de guardarla. Así SSH puede comprobar la identidad del servidor.
4. Crea el entorno `production` en ambos repositorios y, si el plan lo permite, limita sus despliegues a `prod`. Protege la rama `prod` y controla quién puede cambiar sus workflows.
5. En **isamisa_fe → Settings → Actions → General → Access**, permite que `isamisa_be` reutilice el workflow del frontend. Si los repositorios son privados, la opción debe permitir el acceso desde los repositorios privados del mismo propietario.
6. Publica primero `prod` en `isamisa_fe` para que exista el workflow reutilizable y después publica `prod` en `isamisa_be`.

### Preparar el servidor

El servidor Linux debe ser accesible por SSH desde los runners hospedados de GitHub y disponer de Docker Engine y Compose v2.24.4 o superior. El usuario SSH necesita acceso a Docker y permisos de escritura en su carpeta `isamisa`. Instala también `flock` (paquete `util-linux`). El servicio web puede seguir vinculado a una IP de LAN o VPN mediante `APP_BIND_IP`.

Bajo el directorio personal de `SSH_USER`, usa esta estructura:

```text
~/isamisa/
├── isamisa_be/             # Referencia de la imagen del backend
└── isamisa_fe/             # Compose, Caddyfile y referencia de la imagen frontend
    └── .env.production     # Configuración y secretos, creados en el servidor
```

Crea `~/isamisa/isamisa_fe/.env.production` con los valores de la tabla inferior antes de publicar ambas ramas. Protege el archivo con `chmod 600`. El workflow deja los archivos de Compose y el `Caddyfile` en la carpeta del frontend. El código de ambos componentes se ejecuta desde las imágenes publicadas.

La primera publicación registra su imagen a la espera de la otra. Al estar disponibles ambas imágenes, Compose arranca la aplicación. Cada actualización posterior conserva la otra imagen y comparte un bloqueo de despliegue en el servidor. Si falla una actualización y hay un par previo registrado, el workflow intenta restaurar las imágenes anteriores. MySQL y las evidencias conservan sus volúmenes y respaldos independientes.

Verifica el estado desde el servidor con `docker ps --filter label=com.docker.compose.project=grupo-isamisa` y prueba la URL HTTPS y `/api/health` desde la LAN o VPN. Para copiar el certificado de la CA interna, identifica el contenedor frontend con ese comando y usa `docker cp <contenedor-frontend>:/data/caddy/pki/authorities/local/root.crt /tmp/isamisa-root.crt`.

## Preparar el servidor y compilar localmente

- Usa un servidor Linux con Docker Engine y el plugin Docker Compose v2. Clona los repositorios en carpetas hermanas llamadas `frontend` y `backend`. Para otra ubicación del backend, ajusta `BACKEND_CONTEXT` en el entorno de Compose.
- Usa una base MySQL existente o crea una base vacía con `utf8mb4`. El contenedor debe poder resolver y alcanzar su servidor. El usuario de MySQL necesita permisos sobre esa base para las operaciones de la aplicación y la creación inicial de tablas. Si actualizas una base existente, respáldala junto con las evidencias y verifica la compatibilidad del esquema antes del arranque.
- Configura un nombre en DNS para el servidor. Este despliegue está orientado a una LAN o VPN de confianza. La aplicación aún carece de permisos por almacén y limitación de intentos de inicio de sesión.

## Configurar y arrancar

Desde la carpeta del frontend:

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Completa `.env.production` en el servidor:

| Variable | Valor |
| --- | --- |
| `APP_DOMAIN` | Nombre DNS sin protocolo, puerto ni ruta. |
| `APP_BIND_IP` | IP de la interfaz LAN o VPN del servidor. El valor de ejemplo limita el acceso al propio servidor. |
| `APP_TLS_ISSUER` | `internal` para la CA de Caddy. Usa `acme` si el DNS y la red permiten el desafío público de certificados. |
| `DATABASE_URL` | URL de MySQL con `mysql+pymysql://`. Codifica los caracteres reservados del usuario y contraseña como parte de la URL. |
| `DATABASE_SSL` | `true` para verificar el certificado de MySQL con las CA del sistema y el nombre del servidor. Configura también la cuenta de MySQL con `REQUIRE SSL` si la conexión debe exigir TLS. |
| `INITIAL_ADMIN_PASSWORD` | Para una base vacía, una contraseña temporal aleatoria de 16 a 128 caracteres. Con una base existente se conservan los usuarios. Si `ADMIN` conserva la contraseña predeterminada, cámbiala en el entorno anterior antes del despliegue. |

```sh
docker compose --env-file .env.production config --quiet
docker compose --env-file .env.production up -d --build --wait --wait-timeout 120
docker compose --env-file .env.production ps
```

Con `APP_TLS_ISSUER=internal`, extrae el certificado público de la CA e instálalo como raíz de confianza en los equipos que usarán la aplicación. El volumen de Caddy conserva la CA entre reinicios.

```sh
docker compose --env-file .env.production cp frontend:/data/caddy/pki/authorities/local/root.crt /tmp/isamisa-root.crt
```

Abre `https://<APP_DOMAIN>/` y verifica que `https://<APP_DOMAIN>/api/health` devuelva `status: ok`. Para una instalación nueva, inicia sesión como `ADMIN` y cambia la contraseña temporal. Después puedes retirar `INITIAL_ADMIN_PASSWORD` del archivo y recrear el backend para quitarla del entorno del contenedor.

## Evidencias, actualizaciones y diagnóstico

- El volumen Docker `grupo-isamisa-audit-uploads` conserva los adjuntos. Para trasladar una instalación existente, copia el contenido de su carpeta `audit_uploads` a la raíz del volumen, conserva los nombres exactos y verifica que el UID/GID `10001:10001` tenga acceso. Mantén los respaldos de este volumen coordinados con los de MySQL.
- Para actualizar, actualiza los dos checkouts y repite `up -d --build --wait`. Conserva los volúmenes y los respaldos para poder recuperar archivos y certificados.
- Usa `docker compose --env-file .env.production logs --tail 100 backend frontend` para diagnosticar el arranque. El backend escucha en el puerto 8000 dentro de la red de Compose. Caddy atiende la interfaz y la API bajo el mismo dominio.
