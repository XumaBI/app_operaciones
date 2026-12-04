// Modelos de Mes Colectivo: qué colectivo corresponde a cada mes para una
// combinación de gasera + aseguradora + producto. Reemplaza el archivo
// MesColectivo que usaban las automatizaciones.

// Opción de una tabla maestra (distribuidora, aseguradora, producto).
export type OpcionCatalogo = { id: number; nombre: string };

// Valores permitidos en cada selector y en la carga masiva. Cada lista viene
// ordenada por nombre.
export type Catalogos = {
  gaseras: OpcionCatalogo[];
  aseguradoras: OpcionCatalogo[];
  productos: OpcionCatalogo[];
};

// Lo que se ENVÍA: gasera, aseguradora y producto viajan por id de la tabla
// maestra. colectivo es texto (conserva ceros a la izquierda); mes es "YYYY-MM".
export type DatosRegistro = {
  gaseraId: number;
  aseguradoraId: number;
  productoId: number;
  colectivo: string;
  mes: string;
};

// Lo que se RECIBE: los ids y además los nombres, para mostrar y exportar.
export type RegistroMesColectivo = DatosRegistro & {
  id: number;
  gasera: string;
  aseguradora: string;
  producto: string;
  actualizadoEn: string; // ISO 8601 con zona
  actualizadoPor: string; // usuario que hizo el último cambio
};

export type ResultadoMasivo = {
  agregados: number;
};
