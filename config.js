/*
 * ============================================================
 *  CONFIGURACIÓN DE FRITOS DE LA U
 *  Edita este archivo en VS Code, luego:
 *     git add config.js
 *     git commit -m "Cambio de precios"
 *     git push
 *  En 1 o 2 minutos la página ya muestra los cambios.
 * ============================================================
 *
 *  Productos:
 *   id        -> código corto, NO lo cambies una vez usado (con él se guarda el inventario)
 *   nombre    -> como lo ven los trabajadores
 *   precio    -> precio de venta al público
 *   costo     -> lo que se le paga al proveedor por unidad
 *   proveedor -> true si llega en el pedido diario del proveedor (se suma a lo que se le debe)
 *   activo    -> false para ocultarlo sin borrarlo
 *
 *  Ojo: este archivo es público si el repositorio es público (cualquiera podría ver los costos).
 */
window.FRITOS = {
  // URL de la aplicación web de Google Apps Script (README, paso 3)
  API_URL: "https://script.google.com/macros/s/AKfycbzmoXcuw0as9arPZx9WAhe5_PAY34O34TZZKdY28Qd9bIcrJEzIrNBi7FplrxjW0HIrqg/exec",

  puntos: ["Bloque 19", "Piscina"],

  tarifas: {
    hora: 7500,        // pago por hora normal
    cierre: 10500,     // pago por hora de cierre
    varios: 6000,      // "varios" del día (se pone solo en el primer turno del día)
    domicilio: 10000,  // domicilio del pedido del proveedor (una vez por día y punto)
  },

  productos: [
    { id: "emp",  nombre: "Empanadas",            precio: 4000,  costo: 1900,  proveedor: true,  activo: true },
    { id: "pp",   nombre: "Pastel solo pollo",    precio: 4800,  costo: 2800,  proveedor: true,  activo: true },
    { id: "ppp",  nombre: "Pastel papa pollo",    precio: 4500,  costo: 2500,  proveedor: true,  activo: true },
    { id: "ahs",  nombre: "Arepa solo huevo",     precio: 4000,  costo: 2500,  proveedor: true,  activo: true },
    { id: "ahc",  nombre: "Arepa huevo + carne",  precio: 5000,  costo: 3050,  proveedor: true,  activo: true },
    { id: "eca",  nombre: "Emp. cerdo agridulce", precio: 4500,  costo: 2600,  proveedor: true,  activo: true },
    { id: "gas",  nombre: "Gaseosa",              precio: 2500,  costo: 1800,  proveedor: false, activo: true },
    { id: "gasg", nombre: "Gaseosa grande",       precio: 4000,  costo: 0,     proveedor: false, activo: true },
    { id: "tin",  nombre: "Tinto",                precio: 2000,  costo: 1300,  proveedor: false, activo: true },
    { id: "cor",  nombre: "Correctores",          precio: 2500,  costo: 0,     proveedor: false, activo: true },
    { id: "poc",  nombre: "Pocillos",             precio: 15000, costo: 10000, proveedor: false, activo: true },
    { id: "gal",  nombre: "Galletas",             precio: 1000,  costo: 0,     proveedor: false, activo: true },
  ],

  // Insumos que se cuentan al entregar cada turno (código, nombre)
  insumos: [
    ["BEB-001", "Agua"], ["BEB-002", "Gaseosa"],
    ["CAF-001", "Café"], ["CAF-002", "Azúcar"], ["CAF-003", "Endulzante"], ["CAF-004", "Mezcladores"], ["CAF-005", "Vasos"],
    ["CAF-006", "Bolsas blancas"], ["CAF-007", "Bolsas transparentes"], ["CAF-008", "Bolsas para llevar"], ["CAF-009", "Bolsas metálicas"],
    ["HIG-001", "Jabón"], ["HIG-002", "Esponja"], ["HIG-003", "Gel antibacterial"], ["HIG-004", "Toallas absorbentes"],
    ["HIG-005", "Servilletas"], ["HIG-006", "Paños multiusos"],
    ["AJI-001", "Ají extra picante"], ["AJI-002", "Ají picante"],
    ["SAL-001", "Salsa BBQ"], ["SAL-002", "Salsa maíz"], ["SAL-003", "Salsa piña"], ["SAL-004", "Salsa rosada"], ["SAL-005", "Salsa showey"],
  ],

  // Billetes y monedas para contar la caja
  billetes: [100000, 50000, 20000, 10000, 5000, 2000],
  monedas: [1000, 500, 200, 100, 50],
};
