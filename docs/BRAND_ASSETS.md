# Identidad visual de Dojirapp

Desde el 30 de octubre de 2026, la marca oficial es el cinturón anudado de la propuesta 3 elegida por Raúl. La fuente vectorial es `frontend/src/assets/brand-mark.svg`; el componente compartido la importa directamente para que la landing, el ingreso y todos los perfiles utilicen el mismo recurso y sus mismos colores. Es una adaptación vectorial de la propuesta seleccionada, con seis pliegues de color dorado plano para conservar la nitidez.

Desde `frontend`, `npm run brand:generate` actualiza iconos web y PWA, Apple Touch, imagen para enlaces, fuentes de icono y pantalla de inicio, y las pantallas nativas presentes. `npm run brand:check` detecta recursos que quedaron desactualizados; también se ejecuta antes de compilar. Las fuentes incluidas para generar la imagen social conservan sus licencias OFL.

El generador conserva los tamaños de las pantallas nativas y añade una revisión a las URL de favicon, iconos PWA e imagen social para renovar la caché. Los símbolos de navegación usan la importación de Vite y reciben un nombre de archivo con hash.

Para generar también el kit descargable de logos, perfiles y portadas, ejecuta `npm run brand:generate -- --social`. Compruébalo con `npm run brand:check -- --social`. Las salidas de redes se conservan fuera de Git; las fuentes vectoriales y sus generadores están versionados.

El generador también sincroniza los iconos Android adaptativos y tradicionales, el icono iOS, el mantenedor y los marcadores descargables. Los recursos de redes incluyen perfiles, símbolos transparentes, logos y portadas. Cambiar recursos nativos del proyecto no modifica una APK que ya está instalada: requiere una compilación nueva con una firma compatible. El despliegue web conserva la APK publicada; la preparación de la firma sigue siendo un pendiente separado.

La tipografía de la imagen social está convertida a trazados en `frontend/src/assets/brand-share.svg`, para que el contenedor no dependa de fuentes del sistema ni Fontconfig. Para modificar sus textos, actualiza `frontend/scripts/brand-share.py`, ejecútalo con FontTools (`uv run --with fonttools python scripts/brand-share.py` desde `frontend`) y después ejecuta `npm run brand:generate`.
