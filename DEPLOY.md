# Despliegue de G.I. ISAMISA (Frontend)

Consulta la guía completa en `isamisa_be/DEPLOY.md`.

Resumen:
- En el servidor: crea `~/isamisa/isamisa_fe/.env` (`chmod 600`) a partir de `.env.example` con tu `SITE_ADDRESS` (dominio o `isamisa.<ip-con-guiones>.sslip.io`).
- En GitHub (*Settings → Environments → production*, rama `prod`): configura los secretos `SSH_HOST`, `SSH_USER` y `SSH_PRIVATE_KEY`.
- Haz push a `prod`: compila la imagen, levanta `isamisa-fe`, publica `/opt/caddy/sites/isamisa.caddy` y recarga Caddy.
