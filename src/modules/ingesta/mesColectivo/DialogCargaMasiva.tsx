import { useMemo, useRef, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import Stepper from "@mui/material/Stepper";
import Step from "@mui/material/Step";
import StepLabel from "@mui/material/StepLabel";
import CircularProgress from "@mui/material/CircularProgress";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef } from "@mui/x-data-grid";

import UploadFileIcon from "@mui/icons-material/UploadFile";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";

import { MAXIMO_MASIVO, crearMasivo } from "./api";
import type {
  Catalogos,
  DatosRegistro,
  OpcionCatalogo,
  RegistroMesColectivo,
} from "./types";
import {
  claveRegistro,
  descargarExcel,
  descargarPlantilla,
  estadoHttp,
  formatearMes,
  leerArchivo,
  mensajeError,
  normalizar,
  traducirRegistrosAFilas,
} from "./utils";
import type { FilaArchivo } from "./utils";
import { useIsMobile } from "../../../shared/hooks/useIsMobile";
import { dialogPaperSx, gridSx } from "./estilos";

type Estado = "nueva" | "existente" | "repetida" | "error";

type FilaRevisada = FilaArchivo & {
  estado: Estado;
  motivo: string;
  datos: DatosRegistro | null; // solo en filas nuevas, con los ids del catálogo
};

const ESTADOS: Record<Estado, { label: string; color: string }> = {
  nueva: { label: "Nueva", color: "#5AE280" },
  existente: { label: "Ya existe", color: "#5AB0E2" },
  repetida: { label: "Repetida", color: "#f59e0b" },
  error: { label: "Con error", color: "#ef4444" },
};

const PASOS = ["Subir archivo", "Revisar", "Resultado"];

// Clasifica cada fila: nueva, ya existente en la BD, repetida dentro del archivo
// o con error. El archivo trae NOMBRES: se convierten al id del catálogo
// comparando sin importar mayúsculas ni espacios.
function revisarFilas(
  filas: FilaArchivo[],
  registros: RegistroMesColectivo[],
  catalogos: Catalogos
): FilaRevisada[] {
  const indice = (lista: OpcionCatalogo[]) =>
    new Map(lista.map((o) => [normalizar(o.nombre), o.id]));
  const gaseras = indice(catalogos.gaseras);
  const aseguradoras = indice(catalogos.aseguradoras);
  const productos = indice(catalogos.productos);
  const existentes = new Map(registros.map((r) => [claveRegistro(r), r]));
  const vistas = new Map<string, number>();

  return filas.map((f) => {
    const errores: string[] = [];
    const resolver = (valor: string, mapa: Map<string, number>, nombre: string) => {
      if (!valor) {
        errores.push(`Falta ${nombre}`);
        return 0;
      }
      const id = mapa.get(normalizar(valor));
      if (id === undefined) {
        errores.push(`${nombre[0].toUpperCase()}${nombre.slice(1)} «${valor}» no está en el catálogo`);
      }
      return id ?? 0;
    };
    const gaseraId = resolver(f.gasera, gaseras, "gasera");
    const aseguradoraId = resolver(f.aseguradora, aseguradoras, "aseguradora");
    const productoId = resolver(f.producto, productos, "producto");
    if (!f.colectivo) errores.push("Falta colectivo");
    else if (f.colectivo.length > 50) errores.push("Colectivo de más de 50 caracteres");
    if (!f.mes) {
      errores.push(
        f.mesTexto ? `Mes «${f.mesTexto}» no es válido (usa d/mm/aaaa)` : "Falta mes"
      );
    }

    if (errores.length > 0) {
      return { ...f, estado: "error", motivo: errores.join(". "), datos: null };
    }

    const datos: DatosRegistro = {
      gaseraId,
      aseguradoraId,
      productoId,
      colectivo: f.colectivo,
      mes: f.mes!,
    };
    const clave = claveRegistro(datos);
    const existente = existentes.get(clave);
    if (existente) {
      return {
        ...f,
        estado: "existente",
        motivo:
          existente.mes === datos.mes
            ? "Ya está registrado"
            : `Ya existe con mes ${formatearMes(existente.mes)}; modifícalo desde la tabla`,
        datos: null,
      };
    }
    const filaPrevia = vistas.get(clave);
    if (filaPrevia !== undefined) {
      return {
        ...f,
        estado: "repetida",
        motivo: `Repite la fila ${filaPrevia}`,
        datos: null,
      };
    }
    vistas.set(clave, f.fila);
    return { ...f, estado: "nueva", motivo: "", datos };
  });
}

type Props = {
  catalogos: Catalogos;
  registros: RegistroMesColectivo[];
  onClose: () => void;
  onCargado: (agregados: number) => void;
};

export function DialogCargaMasiva({ catalogos, registros, onClose, onCargado }: Props) {
  const isMobile = useIsMobile();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [paso, setPaso] = useState(0);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [filas, setFilas] = useState<FilaRevisada[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Estado | "todas">("todas");
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const [agregados, setAgregados] = useState(0);

  const conteo = useMemo(() => {
    const c: Record<Estado, number> = { nueva: 0, existente: 0, repetida: 0, error: 0 };
    filas.forEach((f) => c[f.estado]++);
    return c;
  }, [filas]);

  const filasVisibles = filtro === "todas" ? filas : filas.filter((f) => f.estado === filtro);
  const omitidas = filas.length - conteo.nueva;

  const procesar = async (archivo: File) => {
    setLeyendo(true);
    setErrorLectura(null);
    try {
      const { filas: leidas, avisos: avisosLectura } = await leerArchivo(archivo);
      setFilas(revisarFilas(leidas, registros, catalogos));
      setAvisos(avisosLectura);
      setNombreArchivo(archivo.name);
      setFiltro("todas");
      setErrorGuardar(null);
      setPaso(1);
    } catch (e) {
      setErrorLectura(
        e instanceof Error ? e.message : "No se pudo leer el archivo."
      );
    } finally {
      setLeyendo(false);
    }
  };

  const excedeMaximo = conteo.nueva > MAXIMO_MASIVO;
  // Con errores no se envía nada: la carga es todo o nada y se corrige primero.
  const bloqueadaPorErrores = conteo.error > 0;

  const confirmar = async () => {
    const aEnviar = filas.filter((f) => f.datos);
    if (aEnviar.length === 0 || bloqueadaPorErrores || excedeMaximo) return;
    setGuardando(true);
    setErrorGuardar(null);
    try {
      const res = await crearMasivo(aEnviar.map((f) => f.datos!));
      setAgregados(res.agregados);
      setPaso(2);
      onCargado(res.agregados);
    } catch (e) {
      const mensaje = mensajeError(
        e,
        "No se pudo completar la carga. No se guardó ningún registro."
      );
      const traducido = traducirRegistrosAFilas(
        mensaje,
        aEnviar.map((f) => f.fila)
      );
      // La API ya suele decir "No se guardó ningún registro."; no repetirlo.
      const aclarar =
        (estadoHttp(e) === 409 || estadoHttp(e) === 422) &&
        !/ningún registro/i.test(traducido);
      setErrorGuardar(aclarar ? `${traducido} No se guardó ningún registro.` : traducido);
    } finally {
      setGuardando(false);
    }
  };

  const descargarObservaciones = () => {
    const conObservacion = filas.filter((f) => f.estado !== "nueva");
    descargarExcel(
      [
        ["FILA", "ESTADO", "GASERA", "ASEGURADORA", "PRODUCTO", "COLECTIVO", "MES COLEC", "MOTIVO"],
        ...conObservacion.map((f) => [
          f.fila,
          ESTADOS[f.estado].label,
          f.gasera,
          f.aseguradora,
          f.producto,
          f.colectivo,
          f.mesTexto,
          f.motivo,
        ]),
      ],
      `Observaciones_${nombreArchivo.replace(/\.[^.]+$/, "")}.xlsx`,
      [6, 11, 14, 14, 26, 12, 12, 50]
    );
  };

  const columnas: GridColDef<FilaRevisada>[] = [
    { field: "fila", headerName: "Fila", width: 70, type: "number" },
    {
      field: "estado",
      headerName: "Estado",
      width: 115,
      renderCell: ({ row }) => (
        <Chip
          size="small"
          label={ESTADOS[row.estado].label}
          sx={{
            color: ESTADOS[row.estado].color,
            bgcolor: `${ESTADOS[row.estado].color}1f`,
            fontWeight: 600,
            fontSize: "11px",
          }}
        />
      ),
    },
    { field: "gasera", headerName: "Gasera", width: 110 },
    { field: "aseguradora", headerName: "Aseguradora", width: 115 },
    { field: "producto", headerName: "Producto", width: 180 },
    { field: "colectivo", headerName: "Colectivo", width: 95 },
    {
      field: "mesTexto",
      headerName: "Mes",
      width: 95,
      valueGetter: (_v, row) => (row.mes ? formatearMes(row.mes) : row.mesTexto),
    },
    { field: "motivo", headerName: "Observación", flex: 1, minWidth: 220 },
  ];

  const cerrar = guardando || leyendo ? undefined : onClose;

  return (
    <Dialog
      open
      onClose={cerrar}
      fullWidth
      maxWidth="lg"
      fullScreen={isMobile}
      slotProps={{ paper: { sx: dialogPaperSx } }}
    >
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <UploadFileIcon sx={{ color: "primary.main" }} />
        Carga masiva
      </DialogTitle>

      <DialogContent>
        <Stepper activeStep={paso} alternativeLabel sx={{ mb: 3 }}>
          {PASOS.map((p) => (
            <Step key={p}>
              <StepLabel>{p}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {/* ── Paso 1: subir ─────────────────────────────────────────────── */}
        {paso === 0 && (
          <>
            <Box
              role="button"
              tabIndex={0}
              aria-label="Seleccionar archivo para la carga masiva"
              onClick={() => !leyendo && inputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !leyendo) {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastrando(false);
                const archivo = e.dataTransfer.files[0];
                if (archivo && !leyendo) procesar(archivo);
              }}
              sx={{
                border: "1.5px dashed",
                borderColor: arrastrando ? "primary.main" : "rgba(255,255,255,0.18)",
                bgcolor: arrastrando ? "rgba(0,167,47,0.06)" : "rgba(255,255,255,0.02)",
                borderRadius: 2,
                p: { xs: 3, sm: 5 },
                textAlign: "center",
                cursor: leyendo ? "progress" : "pointer",
                transition: "all 0.2s",
                outline: "none",
                "&:hover, &:focus-visible": {
                  borderColor: "primary.main",
                  bgcolor: "rgba(0,167,47,0.04)",
                },
              }}
            >
              {leyendo ? (
                <CircularProgress size={34} />
              ) : (
                <UploadFileIcon sx={{ fontSize: 40, color: "rgba(255,255,255,0.35)" }} />
              )}
              <Typography fontWeight={600} mt={1.5}>
                {leyendo ? "Leyendo archivo…" : "Haz clic o arrastra el archivo aquí"}
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                Excel (.xlsx, .xls) o CSV separado por punto y coma
              </Typography>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  if (archivo) procesar(archivo);
                  e.target.value = "";
                }}
              />
            </Box>

            {errorLectura && (
              <Alert severity="error" variant="outlined" sx={{ mt: 2 }}>
                {errorLectura}
              </Alert>
            )}

            <Box
              sx={{
                mt: 2.5,
                display: "flex",
                gap: 2,
                alignItems: { sm: "center" },
                justifyContent: "space-between",
                flexDirection: { xs: "column", sm: "row" },
              }}
            >
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Columnas: <b>GASERA, ASEGURADORA, PRODUCTO, COLECTIVO</b> y{" "}
                <b>MES COLEC</b>. Usa los nombres tal como aparecen en los
                selectores (productos maestros, p. ej. «FUTURO PROTEGIDO»; nombres
                antiguos como «FPP 1» no se reconocen). El mes puede venir como
                1/07/2010, 2010-07 o fecha de Excel. Antes de guardar podrás revisar
                cada fila.
              </Typography>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={descargarPlantilla}
                sx={{ flexShrink: 0 }}
              >
                Descargar plantilla
              </Button>
            </Box>
          </>
        )}

        {/* ── Paso 2: revisar ───────────────────────────────────────────── */}
        {paso === 1 && (
          <>
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
              <b style={{ color: "white" }}>{nombreArchivo}</b> · {filas.length} fila
              {filas.length !== 1 ? "s" : ""} leída{filas.length !== 1 ? "s" : ""}. Solo
              se agregarán las filas nuevas; las que ya existen o se repiten se omiten.
            </Typography>

            {bloqueadaPorErrores && (
              <Alert severity="error" variant="outlined" sx={{ mb: 1.5 }}>
                {conteo.error} fila{conteo.error !== 1 ? "s tienen" : " tiene"} errores.
                La carga es todo o nada: corrige el archivo (descarga las observaciones
                para ver el detalle) y vuelve a subirlo.
              </Alert>
            )}
            {excedeMaximo && (
              <Alert severity="error" variant="outlined" sx={{ mb: 1.5 }}>
                Hay {conteo.nueva.toLocaleString("es-CO")} filas nuevas y el máximo por
                carga es {MAXIMO_MASIVO.toLocaleString("es-CO")}. Divide el archivo.
              </Alert>
            )}

            {avisos.map((a) => (
              <Alert key={a} severity="warning" variant="outlined" sx={{ mb: 1.5 }}>
                {a}
              </Alert>
            ))}

            <Box display="flex" gap={1} flexWrap="wrap" mb={1.5}>
              <Chip
                label={`Todas (${filas.length})`}
                onClick={() => setFiltro("todas")}
                variant={filtro === "todas" ? "filled" : "outlined"}
              />
              {(Object.keys(ESTADOS) as Estado[]).map((e) => (
                <Chip
                  key={e}
                  label={`${ESTADOS[e].label} (${conteo[e]})`}
                  onClick={() => setFiltro(e)}
                  disabled={conteo[e] === 0}
                  variant={filtro === e ? "filled" : "outlined"}
                  sx={{
                    color: ESTADOS[e].color,
                    borderColor: `${ESTADOS[e].color}66`,
                    bgcolor: filtro === e ? `${ESTADOS[e].color}26` : undefined,
                  }}
                />
              ))}
            </Box>

            <Box sx={{ height: { xs: 380, md: 400 } }}>
              <DataGrid
                rows={filasVisibles}
                columns={columnas}
                getRowId={(f) => f.fila}
                density="compact"
                disableRowSelectionOnClick
                disableColumnFilter
                initialState={{ pagination: { paginationModel: { pageSize: 50 } } }}
                pageSizeOptions={[50, 100]}
                sx={gridSx}
              />
            </Box>

            {conteo.nueva === 0 && !bloqueadaPorErrores && (
              <Alert severity="info" variant="outlined" sx={{ mt: 2 }}>
                No hay filas nuevas para agregar. Revisa las observaciones o carga otro
                archivo.
              </Alert>
            )}
            {errorGuardar && (
              <Alert severity="error" variant="outlined" sx={{ mt: 2 }}>
                {errorGuardar}
              </Alert>
            )}
          </>
        )}

        {/* ── Paso 3: resultado ─────────────────────────────────────────── */}
        {paso === 2 && (
          <Box textAlign="center" py={3}>
            <CheckCircleOutlineIcon sx={{ fontSize: 52, color: "#5AE280" }} />
            <Typography variant="h6" fontWeight={600} mt={1}>
              Se agregaron {agregados} registro{agregados !== 1 ? "s" : ""}
            </Typography>
            {omitidas > 0 ? (
              <>
                <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
                  {omitidas} fila{omitidas !== 1 ? "s" : ""} omitida
                  {omitidas !== 1 ? "s" : ""}: {conteo.existente} ya existían y{" "}
                  {conteo.repetida} estaban repetidas.
                </Typography>
                <Button
                  startIcon={<FileDownloadOutlinedIcon />}
                  onClick={descargarObservaciones}
                  color="inherit"
                  sx={{ mt: 2 }}
                >
                  Descargar filas omitidas
                </Button>
              </>
            ) : (
              <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
                Todas las filas del archivo se guardaron.
              </Typography>
            )}
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1, flexWrap: "wrap" }}>
        {paso === 1 && (
          <>
            {omitidas > 0 && (
              <Button
                startIcon={<FileDownloadOutlinedIcon />}
                onClick={descargarObservaciones}
                color="inherit"
                disabled={guardando}
                sx={{ mr: "auto" }}
              >
                Descargar observaciones
              </Button>
            )}
            <Button color="inherit" onClick={() => setPaso(0)} disabled={guardando}>
              Cambiar archivo
            </Button>
            <Button
              variant="contained"
              onClick={confirmar}
              disabled={
                conteo.nueva === 0 || bloqueadaPorErrores || excedeMaximo || guardando
              }
              startIcon={guardando ? <CircularProgress size={16} color="inherit" /> : null}
            >
              {guardando
                ? "Guardando…"
                : `Agregar ${conteo.nueva} registro${conteo.nueva !== 1 ? "s" : ""}`}
            </Button>
          </>
        )}
        {paso === 0 && (
          <Button color="inherit" onClick={onClose} disabled={leyendo}>
            Cancelar
          </Button>
        )}
        {paso === 2 && (
          <Button variant="contained" onClick={onClose}>
            Listo
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
