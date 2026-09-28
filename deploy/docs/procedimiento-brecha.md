# Procedimiento de brecha de seguridad — Dojirapp / Dozai

Plantilla operativa. Completar responsables reales al firmar. No sustituye asesoría legal.
Actualizado: 2026-09-26.

## 1. Detección

Quien detecte el incidente (admin, sensei, hosting, usuario) avisa de inmediato a:

- Contacto privacidad plataforma: `privacidad@dojirapp.cl` (o `VITE_PRIVACY_EMAIL`)
- Canal técnico VPS / Mantenedor

Registrar: fecha/hora UTC, sistema afectado, indicios, si hay exfiltración sospechada.

## 2. Contención (primeras horas)

1. Rotar secretos comprometidos (`JWT_SECRET`, tokens, claves SSH, Basic auth mantenedor).
2. Revocar sesiones: `POST /users/me/logout-others` masivo vía admin o reinicio con nuevo JWT_SECRET.
3. Aislar contenedor/servicio si hace falta; no borrar logs.
4. Conservar evidencia (logs Caddy/API/Postgres) sin difundir datos personales.

## 3. Evaluación

Documentar en una hoja corta:

| Campo | Valor |
|---|---|
| Sistemas | p.ej. dojirapp-api, postgres, mantenedor |
| Categorías de datos | cuentas, asistencia, leads, ARCO, pedidos… |
| Nº aproximado de titulares | |
| Menores involucrados | sí / no / desconocido |
| Probabilidad de acceso indebido | baja / media / alta |
| Riesgo residual | |

## 4. Notificación

Si el riesgo para los titulares es **alto** (según criterio de la Ley 21.719 / Agencia):

1. Notificar a la Agencia de Protección de Datos Personales cuando opere (plazo legal vigente).
2. Informar a los titulares afectados con lenguaje claro: qué pasó, qué datos, qué medidas, cómo ejercer derechos.
3. Si el dojo es responsable (datos de alumnos), el sensei notifica a su comunidad; el operador de Dojirapp asiste como encargado.

Plantilla de aviso a titulares (adaptar):

> El [fecha] detectamos un incidente de seguridad que pudo afectar [datos]. Tomamos [medidas]. Puedes ejercer tus derechos en [URL /privacy#derechos] o escribiendo a [correo].

## 5. Cierre

- Post-mortem en ≤ 15 días: causa raíz, timeline, acciones correctivas.
- Actualizar RAT y este procedimiento si cambian contactos o sistemas.
- Archivar el expediente de incidentes (mín. 24 meses).
