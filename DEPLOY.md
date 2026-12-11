# Despliegue de G.I. ISAMISA con Docker

## Preparar el servidor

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
