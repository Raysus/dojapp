# Monitor externo de Dojirapp

`dojirapp-uptime` ejecuta un cron cada cinco minutos en Cloudflare, independiente
del VPS. Comprueba web y API de Dojirapp y las noticias públicas de OIKKA e Isshin.
Valida HTTP y la estructura del JSON, y reintenta una vez cada petición fallida.
Usa `redirect: 'manual'`, compatible con workerd: una redirección se considera
fallo y no se siguen destinos diferentes al configurado.
Dos ciclos fallidos consecutivos confirman una caída. Envía el aviso al operador
ya configurado, un recordatorio como máximo cada hora y un aviso de recuperación.
No recibe tokens de usuario ni consulta datos privados de las escuelas.

El mismo worker comprueba cada hora que haya una copia externa de la base con
menos de 30 horas. Recorre todas las páginas de metadatos KV; no descarga ni
descifra respaldos. Una copia atrasada genera como máximo un aviso diario.
Si la entrega del correo falla, el aviso no se marca enviado y el siguiente ciclo
vuelve a intentarlo. Los errores no incluyen respuestas del proveedor o secretos.

`STATE/state.lastRunAt` registra cada ciclo terminado: debe tener menos de quince
minutos. Su ausencia/antigüedad requiere revisar Cron Triggers y los registros de
invocación en Cloudflare; no significa que el VPS siga sano. La programación y
el correo dependen de Cloudflare y Resend, respectivamente. Una falla de esos
proveedores necesita supervisión fuera de este mismo worker.

Pruebas locales sin red ni correos: `npm run test:monitor` desde la raíz.
CI las ejecuta obligatoriamente. Las pruebas cubren incidentes, recuperación,
reintentos de entrega, respuestas engañosas, timeout, páginas KV y fechas futuras.

Entrega desde este directorio, usando la cuenta Cloudflare ya autorizada:

```sh
npx wrangler whoami
npx wrangler secret list
npx wrangler deploy --dry-run --outdir /tmp/dojirapp-uptime-build
npx wrangler deploy --keep-vars
npx wrangler deployments list
npx wrangler kv key get state --binding STATE --remote
```

Conservar `STATE`, `BACKUPS`, `RESEND_API_KEY` y los destinatarios existentes.
No imprimir ni versionar el valor de los secretos. El worker no publica una ruta
HTTP, ni necesita habilitar `workers.dev`. Comprobar un `lastRunAt` nuevo tras
el siguiente cron confirma ejecución, además de la respuesta de despliegue.
Un correo real de ensayo requiere una prueba dirigida al operador, sin simular
una caída del VPS ni modificar el estado de incidentes de producción.

La versión `63db712e-b5de-470a-bb70-8757179e3261` quedó desplegada el 24 de octubre
de 2026. El cron registró `lastRunAt: 2026-10-24T20:50:09.898Z`, sin destinos
caídos ni fallos consecutivos. Además de las once pruebas Node, se comprobó la
compatibilidad de las opciones de petición con el runtime workerd real.
