import * as XLSX from "xlsx";
import type { DatosRegistro, RegistroMesColectivo } from "./types";

// ── Meses ─────────────────────────────────────────────────────────────────────
export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const MESES_CORTOS = MESES.map((m) => m.slice(0, 3));

// "2010-07" → "Jul 2010"
export function formatearMes(mes: string): string {
  const [anio, m] = mes.split("-");
  const nombre = MESES_CORTOS[Number(m) - 1];
  return nombre ? `${nombre} ${anio}` : mes;
}

// "2010-07" → "1/07/2010", el formato del archivo original.
export function mesAArchivo(mes: string): string {
  const [anio, m] = mes.split("-");
  return `1/${m}/${anio}`;
}

function armarMes(anio: number, mes: number): string | null {
  if (!Number.isInteger(anio) || !Number.isInteger(mes)) return null;
  if (anio < 1900 || anio > 2100 || mes < 1 || mes > 12) return null;
  return `${anio}-${String(mes).padStart(2, "0")}`;
}

// Acepta fecha nativa de Excel, "1/07/2010" (día primero), "2010-07",
// "2010-07-01" y "07/2010". Devuelve "YYYY-MM" o null si no es válida.
export function parsearMes(valor: unknown): string | null {
  if (typeof valor === "number") {
    const d = XLSX.SSF.parse_date_code(valor) as { y: number; m: number } | null;
    return d ? armarMes(d.y, d.m) : null;
  }
  const t = String(valor ?? "").trim();
  let m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const dia = Number(m[1]);
    return dia >= 1 && dia <= 31 ? armarMes(Number(m[3]), Number(m[2])) : null;
  }
  m = t.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m) return armarMes(Number(m[1]), Number(m[2]));
  m = t.match(/^(\d{1,2})[/-](\d{4})$/);
  if (m) return armarMes(Number(m[2]), Number(m[1]));
  return null;
}

// ── Claves y textos ───────────────────────────────────────────────────────────
export const normalizar = (v: string) => v.trim().replace(/\s+/g, " ").toUpperCase();

// Lo que no puede repetirse: gasera + aseguradora + producto + colectivo.
export const claveRegistro = (
  r: Pick<DatosRegistro, "gaseraId" | "aseguradoraId" | "productoId" | "colectivo">
) => `${r.gaseraId}|${r.aseguradoraId}|${r.productoId}|${normalizar(r.colectivo)}`;

export const describirRegistro = (r: RegistroMesColectivo) =>
  `${r.gasera} · ${r.aseguradora} · ${r.producto} · ${r.colectivo} (${formatearMes(r.mes)})`;

// En la carga masiva la API dice "registro N" (posición en el arreglo enviado,
// desde 1). Lo traduce a la fila del archivo para que el usuario la encuentre.
export function traducirRegistrosAFilas(mensaje: string, filas: number[]): string {
  return mensaje.replace(
    /\b(?:([Ee]l|[Dd]el) )?([Rr])egistro (\d+)\b/g,
    (original, art: string | undefined, r: string, n: string) => {
      const fila = filas[Number(n) - 1];
      if (fila === undefined) return original;
      const articulo = !art
        ? ""
        : art.toLowerCase() === "el"
        ? `${art[0] === "E" ? "L" : "l"}a `
        : `${art[0] === "D" ? "D" : "d"}e la `;
      const f = !art && r === "R" ? "F" : "f";
      return `${articulo}${f}ila ${fila} del archivo`;
    }
  );
}

export function formatearFechaHora(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const estadoHttp = (err: unknown): number | undefined =>
  (err as { response?: { status?: number } })?.response?.status;

// Traduce un error de la API a un mensaje para el usuario.
export function mensajeError(err: unknown, porDefecto: string): string {
  const e = err as {
    response?: { status?: number; data?: { detail?: unknown } };
    request?: unknown;
  };
  if (e?.response) {
    const { status, data } = e.response;
    if (typeof data?.detail === "string" && status !== 500) return data.detail;
    if (status === 403) return "No tienes permiso para esta acción.";
    if (status === 404) return "El registro ya no existe. Actualiza la tabla.";
    if (status === 409)
      return "Ya existe un registro con esa gasera, aseguradora, producto y colectivo.";
    return porDefecto;
  }
  if (e?.request) return "No hay conexión con el servidor. Intenta de nuevo.";
  return err instanceof Error && err.message ? err.message : porDefecto;
}

// ── Excel: exportar y plantilla ───────────────────────────────────────────────
const ENCABEZADO_ARCHIVO = ["GASERA", "ASEGURADORA", "PRODUCTO", "COLECTIVO", "MES COLEC"];
const ANCHOS_ARCHIVO = [14, 14, 28, 12, 12];

export function descargarExcel(filas: unknown[][], nombre: string, anchos?: number[]) {
  const hoja = XLSX.utils.aoa_to_sheet(filas);
  if (anchos) hoja["!cols"] = anchos.map((wch) => ({ wch }));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "MesColectivo");
  XLSX.writeFile(libro, nombre);
}

// Exporta con el mismo formato del archivo original, para que pueda volver a
// cargarse tal cual.
export function exportarRegistros(registros: RegistroMesColectivo[]) {
  const hoy = new Date().toISOString().slice(0, 10);
  descargarExcel(
    [
      ENCABEZADO_ARCHIVO,
      ...registros.map((r) => [
        r.gasera,
        r.aseguradora,
        r.producto,
        r.colectivo,
        mesAArchivo(r.mes),
      ]),
    ],
    `MesColectivo_${hoy}.xlsx`,
    ANCHOS_ARCHIVO
  );
}

export function descargarPlantilla() {
  descargarExcel(
    [ENCABEZADO_ARCHIVO, ["CARIBE", "HDI", "FUTURO PROTEGIDO", "8007", "1/07/2010"]],
    "Plantilla_MesColectivo.xlsx",
    ANCHOS_ARCHIVO
  );
}

// ── Lectura de la carga masiva ────────────────────────────────────────────────
export type FilaArchivo = {
  fila: number; // número de fila en el archivo (1 = encabezado)
  gasera: string;
  aseguradora: string;
  producto: string;
  colectivo: string;
  mesTexto: string; // como venía, para mostrarlo si no es válido
  mes: string | null; // "YYYY-MM" o null si no se pudo interpretar
};

const ENCABEZADOS = {
  gasera: ["GASERA", "DISTRIBUIDORA"],
  aseguradora: ["ASEGURADORA"],
  producto: ["PRODUCTO"],
  colectivo: ["COLECTIVO"],
  mes: ["MESCOLEC", "MESCOLECTIVO", "MES"],
} as const;
type Campo = keyof typeof ENCABEZADOS;

const limpiarEncabezado = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");

const texto = (v: unknown) => String(v ?? "").trim();

async function leerCsv(archivo: File): Promise<string[][]> {
  const buffer = await archivo.arrayBuffer();
  let contenido = new TextDecoder("utf-8").decode(buffer);
  // Si no es UTF-8 válido, probablemente viene de Excel en Windows.
  if (contenido.includes("\uFFFD")) {
    contenido = new TextDecoder("windows-1252").decode(buffer);
  }
  const lineas = contenido.replace(/^\uFEFF/, "").split(/\r?\n/);
  const primera = lineas.find((l) => l.trim()) ?? "";
  const sep = primera.includes(";") ? ";" : primera.includes("\t") ? "\t" : ",";
  return lineas.map((l) =>
    l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1"))
  );
}

export async function leerArchivo(
  archivo: File
): Promise<{ filas: FilaArchivo[]; avisos: string[] }> {
  const ext = archivo.name.split(".").pop()?.toLowerCase() ?? "";
  const avisos: string[] = [];
  let tabla: unknown[][];

  if (ext === "csv" || ext === "txt") {
    tabla = await leerCsv(archivo);
  } else if (ext === "xlsx" || ext === "xls") {
    const libro = XLSX.read(await archivo.arrayBuffer(), { type: "array" });
    const hojas = libro.SheetNames;
    if (hojas.length > 1) {
      avisos.push(
        `El archivo tiene ${hojas.length} hojas: se leyó solo la primera («${hojas[0]}»).`
      );
    }
    tabla = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[hojas[0]], {
      header: 1,
      raw: true,
      defval: "",
    });
  } else {
    throw new Error("Formato no permitido. Usa un archivo .xlsx, .xls o .csv.");
  }

  const iEncabezado = tabla.findIndex((f) => f.some((c) => texto(c) !== ""));
  if (iEncabezado < 0) throw new Error("El archivo está vacío.");

  const encabezado = tabla[iEncabezado].map(limpiarEncabezado);
  const columna = {} as Record<Campo, number>;
  const faltan: string[] = [];
  for (const campo of Object.keys(ENCABEZADOS) as Campo[]) {
    const i = ENCABEZADOS[campo]
      .map((n) => encabezado.indexOf(n))
      .find((pos) => pos >= 0);
    if (i === undefined) faltan.push(ENCABEZADOS[campo][0] === "MESCOLEC" ? "MES COLEC" : ENCABEZADOS[campo][0]);
    else columna[campo] = i;
  }
  if (faltan.length > 0) {
    throw new Error(
      `No se encontraron las columnas ${faltan.join(", ")}. Descarga la plantilla para ver el formato.`
    );
  }

  const filas: FilaArchivo[] = [];
  tabla.slice(iEncabezado + 1).forEach((f, k) => {
    if (!f.some((c) => texto(c) !== "")) return;
    const mesCrudo = f[columna.mes];
    const mes = parsearMes(mesCrudo);
    filas.push({
      fila: iEncabezado + k + 2,
      gasera: texto(f[columna.gasera]),
      aseguradora: texto(f[columna.aseguradora]),
      producto: texto(f[columna.producto]),
      colectivo: texto(f[columna.colectivo]),
      mesTexto: typeof mesCrudo === "number" && mes ? mesAArchivo(mes) : texto(mesCrudo),
      mes,
    });
  });

  if (filas.length === 0) throw new Error("El archivo no tiene filas con datos.");
  return { filas, avisos };
}
