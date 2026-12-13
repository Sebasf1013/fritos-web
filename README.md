# Fritos de la U — turnos, inventario y contabilidad

- **Página web** (GitHub Pages): los trabajadores entran con su cédula y contraseña, abren su turno, ven lo que les dejó el turno anterior, anotan lo que llegó y lo que queda, el QR y el conteo de la caja. La página les dice cuánto deben tener en efectivo.
- **Google Sheets**: cada guardado y cada cierre llega solo a tu hoja. Ahí ves los turnos, el inventario, el resumen diario, el semanal, el mensual y la cuenta con el proveedor.
- **Precios**: se cambian en `config.js` desde VS Code y se suben con `git push`.

```
fritos-web/
├── index.html          página
├── app.js              lógica de la página
├── styles.css          diseño
├── config.js           ← PRECIOS, productos, tarifas, puntos, insumos (lo que vas a editar)
└── apps-script/
    ├── Code.gs         servidor que escribe en Google Sheets
    └── appsscript.json zona horaria y permisos
```

---

## Paso 1 — Crear la hoja de Google y el servidor

1. Entra a [sheets.new](https://sheets.new) y ponle de nombre **Fritos de la U — Sistema**.
2. Menú **Extensiones → Apps Script**.
3. Borra lo que aparece en `Código.gs` y pega todo el contenido de `apps-script/Code.gs`. Guarda (Ctrl + S).
4. En el engranaje **Configuración del proyecto**, marca *Mostrar el archivo de manifiesto "appsscript.json"*. Abre ese archivo en el editor, reemplázalo por el contenido de `apps-script/appsscript.json` y guarda.
5. Arriba, en la lista de funciones, elige **setup** y dale **Ejecutar**. Google pide permisos: *Revisar permisos → tu cuenta → Configuración avanzada → Ir a (no seguro) → Permitir*. Es normal, porque el script es tuyo.
6. Vuelve a la hoja: ya están creadas todas las pestañas (Usuarios, Turnos, Inventario, Diario, Semanal, Resumen mensual, etc.). Además aparece el menú **Fritos**.

## Paso 2 — Cédulas y contraseñas

En la pestaña **Usuarios**:

| Cédula | Nombre | Rol | Activo | Contraseña nueva |
|---|---|---|---|---|
| 1001234567 | Yerly | trabajador | Sí | *(escribe aquí la contraseña)* |

- Escribe la **cédula** primero y luego la **contraseña nueva**. Al dar Enter, la contraseña se cifra y la celda queda vacía, así que nadie puede leerla después. Si no se borra sola, usa el menú **Fritos → Cifrar contraseñas nuevas**.
- Para cambiar una contraseña, escribe la nueva en la misma columna.
- Para bloquear a alguien, pon **Activo = No**.
- Ya vienen los nombres del horario de septiembre y Harry como admin. Agrégate tú también.
- Si cambias la cédula de alguien, vuelve a escribirle la contraseña.

## Paso 3 — Publicar el servidor

1. En Apps Script: **Implementar → Nueva implementación**, tipo **Aplicación web**.
2. *Ejecutar como*: **Yo**. *Quién tiene acceso*: **Cualquier usuario**. Esto es necesario para que la página pueda enviar datos; igual nadie entra sin cédula y contraseña.
3. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).
4. Pégala en `config.js`:
   ```js
   API_URL: "https://script.google.com/macros/s/XXXXXXXX/exec",
   ```

> Si algún día cambias `Code.gs`: **Implementar → Gestionar implementaciones → lápiz → Versión: Nueva versión → Implementar**. La URL no cambia.

## Paso 4 — Subir la página a GitHub Pages

En VS Code, abre la carpeta `fritos-web` y en la terminal:

```bash
git init
git add .
git commit -m "Primera versión"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/fritos-de-la-u.git
git push -u origin main
```

(Antes, crea el repositorio vacío `fritos-de-la-u` en github.com → **New repository**.)

En GitHub, entra a **Settings → Pages → Source: Deploy from a branch → main / (root) → Save**. En 1 o 2 minutos la página queda en:

```
https://TU_USUARIO.github.io/fritos-de-la-u/
```

Ese es el link que les mandas a los chicos. En el celular pueden usar *Agregar a pantalla de inicio* y queda como una app.

> **Público o privado:** GitHub Pages gratis necesita un repositorio **público**. Así cualquiera podría ver `config.js`, incluidos los costos del proveedor. Los datos de los turnos y las contraseñas **no** están ahí: viven en tu Google Sheets. Si no quieres que se vean los costos, usa un repositorio privado con GitHub Pro, o pon `costo: 0` y lleva los costos solo en la hoja.

## Cambiar precios (lo de todos los días)

1. Abre `config.js` en VS Code y cambia el `precio`, el `costo`, las tarifas o lo que necesites.
2. Súbelo:
   ```bash
   git add config.js
   git commit -m "Nuevos precios"
   git push
   ```
3. En 1 o 2 minutos la página ya tiene los precios nuevos. Los turnos ya cerrados se quedan con el precio que tenían ese día.

- **Producto nuevo**: copia una línea de `productos` y ponle un `id` nuevo, corto y sin espacios.
- **Ocultar un producto**: pon `activo: false`. No borres el `id` de un producto que ya se usó.

---

## Qué hay en cada pestaña de la hoja

| Pestaña | Qué tiene | ¿La editas tú? |
|---|---|---|
| **Usuarios** | Cédulas, nombres, rol y contraseñas | Sí |
| **Horario** | Quién trabaja cada día, dónde y a qué hora (se muestra en la página) | Sí |
| **Turnos** | Una fila por turno: entrada, salida, base, horas, ventas, QR, efectivo esperado y contado, diferencia | No |
| **Inventario** | Por turno y producto: recibí, llegó, quedan, vendidos, $ venta, $ proveedor | No |
| **Insumos** | Conteo de insumos al cerrar cada turno | No |
| **Diario** | Un renglón por día y punto: ventas, mano de obra, proveedor + domicilio, **resultado** (lo que guarda Harry), QR, efectivo final y **esperado**. Escribe en **Real en banco** y el **Descuadre** sale solo | Solo "Real en banco" |
| **Semanal** | Totales por semana (automático) | No |
| **Movimientos** | Tus gastos, ingresos y repartos (salsas, café, "se dividió en partes iguales"). Gastos en negativo | Sí |
| **Pagos proveedor** | Lo que pagaron Harry en efectivo, tú en efectivo o por consignación | Sí |
| **Resumen mensual** | Por mes: ventas, resultado, movimientos, descuadres, **ahorro acumulado**, compras al proveedor, pagado y **deuda con el proveedor** | No |
| **Productos por mes** | Unidades que llegaron, unidades vendidas y $ al proveedor, por producto y mes | No |

### Cómo se calcula (igual que tu Excel)

- **Vendidos** = recibí + llegó − quedan
- **Dinero total** = ventas + base − mano de obra (horas × 7.500 + horas de cierre × 10.500) − varios − extras
- **Efectivo esperado** = dinero total − QR. **Diferencia de caja** = billetes + monedas contados − efectivo esperado.
- **Pago al proveedor** = llegó × precio proveedor (solo productos con `proveedor: true`) + domicilio (una vez por día y punto, si llegó pedido)
- **Resultado del día** = ventas − mano de obra − varios − extras − pago al proveedor. Es lo mismo que "Guarda Harry" del Excel: el lunes 23 de nov da −76.700.
- Al cerrar, lo que **queda** pasa como **recibí** del siguiente turno en ese punto, y la caja contada pasa como **base**.

## Si algo falla

- **"Falta configurar"** en la página: no pegaste la URL en `config.js`, o no hiciste `git push`.
- **"Cédula o contraseña incorrecta"**: revisa en Usuarios que la cédula esté bien y que Activo diga Sí. Vuelve a escribir la contraseña.
- **"Falta la hoja …"**: en la hoja, menú **Fritos → Preparar / reparar hojas**.
- **Cambié Code.gs y no se nota**: tienes que publicar una versión nueva (paso 3).
- **El Diario no cuadra con los turnos** (por ejemplo, si borraste filas): menú **Fritos → Recalcular hoja Diario**. No toca "Real en banco".
- **Sin internet en el puesto**: lo que escriben se guarda en el celular y se envía al siguiente cambio. Para **cerrar** el turno sí se necesita conexión.
