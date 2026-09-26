# Cumplimiento Ley 21.719 — Dozai / Dojirapp / sitios

Documento operativo (Registro de Actividades de Tratamiento y checklist).
No sustituye asesoría legal. Actualizado: 2026-09-26.

## Responsables

| Tratamiento | Responsable | Contacto privacidad |
|---|---|---|
| Plataforma Dojirapp (cuentas, planes, pedidos, ARCO) | Operador de Dojirapp | `ra.guti.el@gmail.com` (o `VITE_PRIVACY_EMAIL`) |
| Datos de alumnos/asistencia/caja en un dojo | El dojo / sensei usuario | El correo del dojo; operador actúa como **encargado** |
| Sitio Isshin Akira Temuco | Dojo Isshin Akira | `senseialvear@gmail.com` |
| Sitio OIKKA Chile | OIKKA Chile | `senseialvear@gmail.com` |

Completar RUT y domicilio legal cuando la razón social esté formalizada.

## Registro de actividades (RAT) — resumen

| # | Actividad | Categorías | Titulares | Finalidad | Base | Conservación | Destinatarios |
|---|---|---|---|---|---|---|---|
| 1 | Cuentas Dojirapp | Identificación, credenciales | Usuarios | Prestación del servicio | Contrato | Vida útil + 24 meses | Hosting VPS |
| 2 | Asistencia / grados / examen | Identificación, progreso | Alumnos (posible menores) | Gestión del dojo | Contrato + autorización tutor | Mientras el dojo use el servicio + 24 meses | Hosting; staff del dojo |
| 3 | Caja (ledger) | Datos económicos del dojo | Sensei / referencias en notas | Contabilidad interna | Contrato / interés legítimo | Según necesidad del dojo + 24 meses | Hosting; staff autorizado |
| 4 | Leads de planes | Nombre, email, dojo | Prospectos | Contacto comercial | Consentimiento | 24 meses | Operador |
| 5 | Solicitudes ARCO | Nombre, email, detalle | Titulares | Atender derechos | Obligación legal / consentimiento | 24 meses | Operador / Agencia si aplica |
| 6 | CMS OIKKA/Isshin | Email admin | Operadores | Publicar noticias | Contrato | Mientras haya cuenta | Hosting |
| 7 | Consultas WhatsApp/mail | Contacto | Interesados | Responder consultas | Consentimiento / precontrato | Hasta 24 meses | Canal de mensajería |
| 8 | Analítica web (si se acepta) | Navegación | Visitantes | Mejora del sitio | Consentimiento | Según proveedor / local | Google (si GA activo) |

## Canales ARCO

- Dojirapp: formulario en `/privacy#derechos` → `POST /privacy/requests` (admin lista en API).
- Correo: contacto de privacidad arriba.
- Plazo interno objetivo: **30 días corridos**.

## Checklist despliegue

- [ ] Migración `PrivacyRequest` aplicada (`prisma migrate deploy`).
- [ ] `VITE_PRIVACY_EMAIL` / correo real en políticas.
- [ ] HTTPS en Dojirapp (dominio propio) — pendiente de infra.
- [ ] Revisar que GA no esté activo sin banner (OIKKA/Isshin ya gatean por consentimiento).
- [ ] Contratos/encargado con proveedor de hosting y backups.
- [ ] Procedimiento de brecha: detectar → contener → evaluar → notificar titulares/Agencia si corresponde.
- [ ] Capacitar a senseis: no cargar datos sensibles innecesarios; tutores para menores.

## Incidente de seguridad (mínimo)

1. Cortar acceso comprometido (rotar secretos, revocar tokens).
2. Registrar qué datos y cuántos titulares.
3. Notificar al contacto de privacidad y, si el riesgo es alto, a titulares y Agencia según ley vigente.
4. Post-mortem y medidas correctivas.
