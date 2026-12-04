import apiClient from "../../../api/apiClient";
import type {
  Catalogos,
  DatosRegistro,
  RegistroMesColectivo,
  ResultadoMasivo,
} from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Capa de datos de Mes Colectivo.
//
// Permisos (la API los valida en cada endpoint):
//   mes-colectivo        → consultar (los dos GET)
//   mes-colectivo-admin  → crear, modificar, eliminar y carga masiva (incluye consultar)
//
// Contrato:
//   GET   /mes-colectivo            -> RegistroMesColectivo[] (solo activos)
//   GET   /mes-colectivo/catalogos  -> Catalogos (id + nombre de las tablas maestras)
//   POST  /mes-colectivo            DatosRegistro -> RegistroMesColectivo (201)
//   PATCH /mes-colectivo/:id        DatosRegistro COMPLETO -> RegistroMesColectivo
//   POST  /mes-colectivo/eliminar   {ids} -> 204. Borrado lógico, todo o nada (404).
//   POST  /mes-colectivo/masivo     {registros: DatosRegistro[]} -> ResultadoMasivo
//                                   Todo o nada, máximo 5.000. En los mensajes,
//                                   "registro N" es la posición en el arreglo (desde 1).
//
// Errores con {detail: "<mensaje en español>"}: 401, 403, 404, 409 (duplicado),
// 422 (datos inválidos).
// ─────────────────────────────────────────────────────────────────────────────

export const PERMISO_CONSULTAR = "mes-colectivo";
export const PERMISO_ADMINISTRAR = "mes-colectivo-admin";

export const MAXIMO_MASIVO = 5000;

// Solo los campos del contrato: el PATCH reemplaza los cinco.
const cuerpo = (d: DatosRegistro): DatosRegistro => ({
  gaseraId: d.gaseraId,
  aseguradoraId: d.aseguradoraId,
  productoId: d.productoId,
  colectivo: d.colectivo,
  mes: d.mes,
});

export async function listarRegistros(): Promise<RegistroMesColectivo[]> {
  const res = await apiClient.get<RegistroMesColectivo[]>("/mes-colectivo");
  return res.data;
}

export async function obtenerCatalogos(): Promise<Catalogos> {
  const res = await apiClient.get<Catalogos>("/mes-colectivo/catalogos");
  return res.data;
}

export async function crearRegistro(
  datos: DatosRegistro
): Promise<RegistroMesColectivo> {
  const res = await apiClient.post<RegistroMesColectivo>("/mes-colectivo", cuerpo(datos));
  return res.data;
}

export async function actualizarRegistro(
  id: number,
  datos: DatosRegistro
): Promise<RegistroMesColectivo> {
  const res = await apiClient.patch<RegistroMesColectivo>(
    `/mes-colectivo/${id}`,
    cuerpo(datos)
  );
  return res.data;
}

export async function eliminarRegistros(ids: number[]): Promise<void> {
  await apiClient.post("/mes-colectivo/eliminar", { ids });
}

export async function crearMasivo(
  registros: DatosRegistro[]
): Promise<ResultadoMasivo> {
  const res = await apiClient.post<ResultadoMasivo>("/mes-colectivo/masivo", {
    registros: registros.map(cuerpo),
  });
  return res.data;
}
