# FP Mailing - FP Tecnologi & System

Aplicacion de escritorio para preparar, previsualizar y enviar correos HTML con SMTP.
Incluye icono de marca para la ventana, instalador y accesos directos de Windows.

## Ejecutar

```powershell
cd app
npm install
npm start
```

## Configuracion

Complete el servidor SMTP, puerto, usuario, contraseña, nombre remitente y correo remitente.

La contraseña se protege con `safeStorage` de Electron. Los datos de configuracion e historial se
guardan en la carpeta de datos del usuario de Windows.

## Uso

1. Abra un archivo HTML.
2. O seleccione una plantilla del repositorio; el contenido se carga para editar y previsualizar.
3. Escriba el asunto.
4. Configure el SMTP.
5. Use "Enviar prueba".
6. Import un CSV con una columna llamada `Correo` o `Email`.
7. Envie manualmente cada destinatario desde la tabla.
8. Exporte el historial en CSV.

En la vista previa, haga clic en una imagen para sustituirla por un archivo local JPG, PNG o GIF.
La vista y el HTML se actualizan; al enviar, la nueva imagen se incrusta dentro del mensaje.

Al enviar, la aplicacion descarga e incrusta las imagenes `<img src>` HTTPS y las imagenes JPG,
PNG o GIF locales junto al archivo HTML. Los enlaces de imagen se convierten a CID para que el
cliente de correo reciba la imagen adjunta dentro del mensaje. Una imagen inaccesible, HTTP,
demasiado grande o en formato no compatible detiene el envio y muestra un error.

Los campos de CSV pueden insertarse en el HTML usando `{{Nombre}}`, `{{Correo}}` o
`{Nombre}` y `{Correo}`.
