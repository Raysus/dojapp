# Copias de la guía operativa

- `guia-operacion-dojirapp.pdf`: lectura e impresión en A4, índice y marcadores.
- `guia-operacion-dojirapp.html`: lectura sin conexión en un navegador, sin
  dependencias externas; permite copiar los comandos.
- Fuente editable: `docs/GUIA_OPERACION.md`, en la raíz del repositorio.

Después de editar la fuente, regenera ambas copias. Preparación opcional, desde
la raíz, con Python y acceso a Internet para instalar las herramientas:

```bash
python3 -m venv /tmp/dojirapp-manual-env
/tmp/dojirapp-manual-env/bin/python -m pip install markdown-it-py reportlab
/tmp/dojirapp-manual-env/bin/python scripts/export-operation-guide.py
```

Para volver a exportar mientras exista ese entorno, basta el último comando.
Las herramientas de documentación no se agregan a las dependencias de backend o
frontend. El exportador solo lee Markdown y escribe los dos archivos de esta
carpeta; no consulta red ni configuración productiva.

Revisa el PDF después de regenerar: comandos sin recortes, índice funcional y
acentos legibles. Puedes imprimir el HTML desde el navegador si no dispones de
Python. Conserva una copia de los archivos finales fuera del VPS y del chat;
las claves y contraseñas deben guardarse aparte en un gestor seguro.
