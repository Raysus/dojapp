# Identidad visual de Dojirapp

El símbolo dorado sobre fondo negro de la APK es la referencia oficial. La fuente vectorial es `frontend/src/assets/brand-mark.svg`; el componente compartido la importa directamente para que la landing, el ingreso y todos los perfiles utilicen el mismo recurso y sus mismos colores.

Desde `frontend`, `npm run brand:generate` actualiza iconos web y PWA, Apple Touch, imagen para enlaces, fuentes de icono y pantalla de inicio, y las pantallas nativas presentes. `npm run brand:check` detecta recursos que quedaron desactualizados; también se ejecuta antes de compilar. Las fuentes incluidas para generar la imagen social conservan sus licencias OFL.

El generador conserva los tamaños de las pantallas nativas y añade una revisión a las URL de favicon, iconos PWA e imagen social para renovar la caché. Los símbolos de navegación usan la importación de Vite y reciben un nombre de archivo con hash.

Cambiar recursos nativos del proyecto no modifica una APK que ya está instalada: requiere una compilación nueva con una firma compatible. El despliegue web conserva la APK publicada, cuyo icono se usó como referencia; la preparación de la firma sigue siendo un pendiente separado.

La tipografía de la imagen social está convertida a trazados en `frontend/src/assets/brand-share.svg`, para que el contenedor no dependa de fuentes del sistema ni Fontconfig. Para modificar sus textos, actualiza `frontend/scripts/brand-share.py`, ejecútalo con FontTools (`uv run --with fonttools python scripts/brand-share.py` desde `frontend`) y después ejecuta `npm run brand:generate`.
