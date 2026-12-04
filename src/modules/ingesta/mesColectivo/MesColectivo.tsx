import { useCallback, useEffect, useMemo, useState } from "react";
import { ThemeProvider } from "@mui/material/styles";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import InputAdornment from "@mui/material/InputAdornment";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import Skeleton from "@mui/material/Skeleton";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import CircularProgress from "@mui/material/CircularProgress";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef, GridRowSelectionModel } from "@mui/x-data-grid";

import AddIcon from "@mui/icons-material/Add";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import FilterAltOffOutlinedIcon from "@mui/icons-material/FilterAltOffOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";

import { useAuth } from "../../../context/auth-context";
import {
  PERMISO_ADMINISTRAR,
  eliminarRegistros,
  listarRegistros,
  obtenerCatalogos,
} from "./api";
import type { Catalogos, RegistroMesColectivo } from "./types";
import {
  describirRegistro,
  estadoHttp,
  exportarRegistros,
  formatearFechaHora,
  formatearMes,
  mensajeError,
} from "./utils";
import { DialogRegistro } from "./DialogRegistro";
import { DialogCargaMasiva } from "./DialogCargaMasiva";
import { dialogPaperSx, gridSx, temaMesColectivo } from "./estilos";

type Filtros = {
  gasera: string;
  aseguradora: string;
  producto: string;
  anio: string;
  texto: string;
};
const SIN_FILTROS: Filtros = { gasera: "", aseguradora: "", producto: "", anio: "", texto: "" };

type Dialogo =
  | { tipo: "registro"; registro: RegistroMesColectivo | null }
  | { tipo: "masivo" }
  | { tipo: "eliminar"; registros: RegistroMesColectivo[] }
  | null;

type Aviso = { tipo: "success" | "error"; texto: string } | null;

const SELECCION_VACIA: GridRowSelectionModel = { type: "include", ids: new Set() };
const VISIBLES_AL_ELIMINAR = 5;

export default function MesColectivo() {
  const { usuario } = useAuth();
  const puedeAdministrar = !!usuario?.permisosInformes.includes(PERMISO_ADMINISTRAR);

  const [registros, setRegistros] = useState<RegistroMesColectivo[]>([]);
  const [catalogos, setCatalogos] = useState<Catalogos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const [seleccion, setSeleccion] = useState<GridRowSelectionModel>(SELECCION_VACIA);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [eliminando, setEliminando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const [regs, cats] = await Promise.all([listarRegistros(), obtenerCatalogos()]);
      setRegistros(regs);
      setCatalogos(cats);
    } catch (e) {
      setErrorCarga(mensajeError(e, "No se pudieron cargar los registros."));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // ── Filtros ──────────────────────────────────────────────────────────────────
  const opciones = useMemo(() => {
    const unicos = (campo: keyof RegistroMesColectivo) =>
      [...new Set(registros.map((r) => String(r[campo])))].sort();
    return {
      gaseras: unicos("gasera"),
      aseguradoras: unicos("aseguradora"),
      productos: unicos("producto"),
      anios: [...new Set(registros.map((r) => r.mes.slice(0, 4)))].sort().reverse(),
    };
  }, [registros]);

  const filas = useMemo(() => {
    const texto = filtros.texto.trim().toUpperCase();
    return registros.filter(
      (r) =>
        (!filtros.gasera || r.gasera === filtros.gasera) &&
        (!filtros.aseguradora || r.aseguradora === filtros.aseguradora) &&
        (!filtros.producto || r.producto === filtros.producto) &&
        (!filtros.anio || r.mes.startsWith(filtros.anio)) &&
        (!texto ||
          [r.colectivo, r.gasera, r.aseguradora, r.producto].some((v) =>
            v.toUpperCase().includes(texto)
          ))
    );
  }, [registros, filtros]);

  const hayFiltros = Object.values(filtros).some((v) => v !== "");

  // Cambiar los filtros limpia la selección, para no borrar filas que ya no se ven.
  const cambiarFiltro = (campo: keyof Filtros, valor: string) => {
    setFiltros((f) => ({ ...f, [campo]: valor }));
    setSeleccion(SELECCION_VACIA);
  };
  const limpiarFiltros = () => {
    setFiltros(SIN_FILTROS);
    setSeleccion(SELECCION_VACIA);
  };

  // ── Selección ────────────────────────────────────────────────────────────────
  const seleccionados = useMemo(
    () =>
      seleccion.type === "include"
        ? filas.filter((r) => seleccion.ids.has(r.id))
        : filas.filter((r) => !seleccion.ids.has(r.id)),
    [filas, seleccion]
  );

  // ── Acciones ─────────────────────────────────────────────────────────────────
  const alGuardar = (guardado: RegistroMesColectivo, esNuevo: boolean) => {
    setRegistros((prev) =>
      esNuevo ? [...prev, guardado] : prev.map((r) => (r.id === guardado.id ? guardado : r))
    );
    setDialogo(null);
    setAviso({
      tipo: "success",
      texto: esNuevo ? "Registro agregado." : "Cambios guardados.",
    });
  };

  const confirmarEliminar = async (aBorrar: RegistroMesColectivo[]) => {
    setEliminando(true);
    try {
      await eliminarRegistros(aBorrar.map((r) => r.id));
      const ids = new Set(aBorrar.map((r) => r.id));
      setRegistros((prev) => prev.filter((r) => !ids.has(r.id)));
      setSeleccion(SELECCION_VACIA);
      setDialogo(null);
      setAviso({
        tipo: "success",
        texto:
          aBorrar.length === 1
            ? "Registro eliminado."
            : `Se eliminaron ${aBorrar.length} registros.`,
      });
    } catch (e) {
      // 404: alguno ya fue eliminado por otra persona; no se borró ninguno.
      const desactualizado = estadoHttp(e) === 404;
      setAviso({
        tipo: "error",
        texto:
          mensajeError(e, "No se pudo eliminar. Intenta de nuevo.") +
          (desactualizado ? " No se eliminó ninguno; la tabla se actualizó." : ""),
      });
      if (desactualizado) {
        setDialogo(null);
        setSeleccion(SELECCION_VACIA);
        cargar();
      }
    } finally {
      setEliminando(false);
    }
  };

  // ── Columnas ─────────────────────────────────────────────────────────────────
  const columnas: GridColDef<RegistroMesColectivo>[] = [
    { field: "gasera", headerName: "Gasera", flex: 0.8, minWidth: 110 },
    { field: "aseguradora", headerName: "Aseguradora", flex: 0.8, minWidth: 115 },
    { field: "producto", headerName: "Producto", flex: 1.5, minWidth: 190 },
    { field: "colectivo", headerName: "Colectivo", width: 110 },
    {
      field: "mes",
      headerName: "Mes",
      width: 110,
      valueFormatter: (valor: string) => formatearMes(valor),
    },
    {
      field: "actualizadoEn",
      headerName: "Última modificación",
      width: 185,
      renderCell: ({ row }) => (
        <Box sx={{ lineHeight: 1.3, py: 0.5 }}>
          <Typography variant="body2" fontSize="12.5px">
            {formatearFechaHora(row.actualizadoEn)}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {row.actualizadoPor}
          </Typography>
        </Box>
      ),
    },
  ];
  if (puedeAdministrar) {
    columnas.push({
      field: "acciones",
      headerName: "",
      width: 96,
      sortable: false,
      disableColumnMenu: true,
      align: "right",
      renderCell: ({ row }) => (
        <Box display="flex" alignItems="center" height="100%">
          <Tooltip title="Modificar">
            <IconButton
              size="small"
              aria-label={`Modificar colectivo ${row.colectivo}`}
              onClick={() => setDialogo({ tipo: "registro", registro: row })}
            >
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Eliminar">
            <IconButton
              size="small"
              aria-label={`Eliminar colectivo ${row.colectivo}`}
              onClick={() => setDialogo({ tipo: "eliminar", registros: [row] })}
              sx={{ "&:hover": { color: "error.main" } }}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      ),
    });
  }

  const filtroSelect = (
    campo: keyof Filtros,
    label: string,
    valores: string[]
  ) => (
    <TextField
      select
      size="small"
      label={label}
      value={filtros[campo]}
      onChange={(e) => cambiarFiltro(campo, e.target.value)}
      fullWidth
      slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
    >
      <MenuItem value="">
        <em style={{ opacity: 0.6 }}>Todas</em>
      </MenuItem>
      {valores.map((v) => (
        <MenuItem key={v} value={v}>
          {v}
        </MenuItem>
      ))}
    </TextField>
  );

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <ThemeProvider theme={temaMesColectivo}>
      <Box sx={{ p: { xs: "24px 16px", md: "40px 32px" }, maxWidth: 1280, color: "text.primary" }}>
        {/* Encabezado */}
        <Box
          display="flex"
          alignItems={{ md: "flex-start" }}
          justifyContent="space-between"
          flexDirection={{ xs: "column", md: "row" }}
          gap={2}
          mb={3}
        >
          <Box>
            <Box display="flex" alignItems="center" gap={1.5} flexWrap="wrap">
              <Typography variant="h5" fontWeight={600}>
                Mes Colectivo
              </Typography>
              {!puedeAdministrar && (
                <Chip
                  size="small"
                  icon={<LockOutlinedIcon />}
                  label="Solo consulta"
                  sx={{ fontWeight: 600, fontSize: "11px" }}
                />
              )}
            </Box>
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
              Colectivo asignado a cada mes por gasera, aseguradora y producto. Lo usan
              las automatizaciones.
            </Typography>
          </Box>

          <Box display="flex" gap={1} flexWrap="wrap" flexShrink={0}>
            <Button
              variant="outlined"
              color="inherit"
              startIcon={<FileDownloadOutlinedIcon />}
              onClick={() => exportarRegistros(filas)}
              disabled={cargando || filas.length === 0}
            >
              Exportar{hayFiltros ? " vista" : ""}
            </Button>
            {puedeAdministrar && (
              <>
                <Button
                  variant="outlined"
                  color="inherit"
                  startIcon={<UploadFileIcon />}
                  onClick={() => setDialogo({ tipo: "masivo" })}
                  disabled={cargando || !catalogos}
                >
                  Carga masiva
                </Button>
                <Button
                  variant="contained"
                  startIcon={<AddIcon />}
                  onClick={() => setDialogo({ tipo: "registro", registro: null })}
                  disabled={cargando || !catalogos}
                >
                  Nuevo registro
                </Button>
              </>
            )}
          </Box>
        </Box>

        {errorCarga ? (
          <Alert
            severity="error"
            variant="outlined"
            action={
              <Button color="inherit" size="small" startIcon={<RefreshIcon />} onClick={cargar}>
                Reintentar
              </Button>
            }
          >
            {errorCarga}
          </Alert>
        ) : (
          <>
            {/* Filtros */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  lg: "1fr 1fr 1.4fr 0.7fr 1.6fr",
                },
                gap: 1.5,
                mb: 1.5,
              }}
            >
              {filtroSelect("gasera", "Gasera", opciones.gaseras)}
              {filtroSelect("aseguradora", "Aseguradora", opciones.aseguradoras)}
              {filtroSelect("producto", "Producto", opciones.productos)}
              {filtroSelect("anio", "Año", opciones.anios)}
              <TextField
                size="small"
                label="Buscar"
                placeholder="Colectivo, gasera, producto…"
                value={filtros.texto}
                onChange={(e) => cambiarFiltro("texto", e.target.value)}
                fullWidth
                slotProps={{
                  inputLabel: { shrink: true },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: filtros.texto ? (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          aria-label="Borrar búsqueda"
                          onClick={() => cambiarFiltro("texto", "")}
                        >
                          <ClearIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : null,
                  },
                }}
              />
            </Box>

            {/* Barra de estado: conteo, limpiar filtros y acciones sobre selección */}
            <Box
              display="flex"
              alignItems="center"
              justifyContent="space-between"
              gap={1}
              flexWrap="wrap"
              minHeight={40}
              mb={1}
            >
              <Box display="flex" alignItems="center" gap={1}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {cargando
                    ? "Cargando…"
                    : hayFiltros
                    ? `${filas.length.toLocaleString("es-CO")} de ${registros.length.toLocaleString("es-CO")} registros`
                    : `${registros.length.toLocaleString("es-CO")} registros`}
                </Typography>
                {hayFiltros && (
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<FilterAltOffOutlinedIcon />}
                    onClick={limpiarFiltros}
                  >
                    Limpiar filtros
                  </Button>
                )}
              </Box>

              {puedeAdministrar && seleccionados.length > 0 && (
                <Box
                  display="flex"
                  alignItems="center"
                  gap={1}
                  sx={{
                    px: 1.5,
                    py: 0.5,
                    borderRadius: 2,
                    bgcolor: "rgba(239,68,68,0.08)",
                    border: "1px solid rgba(239,68,68,0.25)",
                  }}
                >
                  <Typography variant="body2" fontWeight={600}>
                    {seleccionados.length} seleccionado{seleccionados.length !== 1 ? "s" : ""}
                  </Typography>
                  <Button size="small" color="inherit" onClick={() => setSeleccion(SELECCION_VACIA)}>
                    Quitar selección
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    color="error"
                    startIcon={<DeleteOutlineIcon />}
                    onClick={() => setDialogo({ tipo: "eliminar", registros: seleccionados })}
                  >
                    Eliminar
                  </Button>
                </Box>
              )}
            </Box>

            {/* Tabla */}
            {cargando && registros.length === 0 ? (
              <Box sx={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 2, p: 2 }}>
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} height={40} sx={{ bgcolor: "rgba(255,255,255,0.05)" }} />
                ))}
              </Box>
            ) : (
              <DataGrid
                rows={filas}
                columns={columnas}
                loading={cargando}
                autoHeight
                rowHeight={52}
                checkboxSelection={puedeAdministrar}
                disableRowSelectionOnClick
                disableColumnFilter
                rowSelectionModel={seleccion}
                onRowSelectionModelChange={setSeleccion}
                initialState={{
                  pagination: { paginationModel: { pageSize: 25 } },
                  sorting: { sortModel: [{ field: "mes", sort: "desc" }] },
                }}
                pageSizeOptions={[25, 50, 100]}
                localeText={{
                  noRowsLabel: hayFiltros
                    ? "Ningún registro coincide con los filtros."
                    : "Aún no hay registros. Agrega uno o usa la carga masiva.",
                }}
                sx={{ ...gridSx, minHeight: 300 }}
              />
            )}
          </>
        )}

        {/* Diálogos */}
        {dialogo?.tipo === "registro" && catalogos && (
          <DialogRegistro
            registro={dialogo.registro}
            catalogos={catalogos}
            registros={registros}
            onClose={() => setDialogo(null)}
            onGuardado={alGuardar}
          />
        )}

        {dialogo?.tipo === "masivo" && catalogos && (
          <DialogCargaMasiva
            catalogos={catalogos}
            registros={registros}
            onClose={() => setDialogo(null)}
            onCargado={(n) => {
              cargar();
              setAviso({ tipo: "success", texto: `Carga masiva: ${n} registros agregados.` });
            }}
          />
        )}

        {dialogo?.tipo === "eliminar" && (
          <Dialog
            open
            onClose={eliminando ? undefined : () => setDialogo(null)}
            fullWidth
            maxWidth="sm"
            slotProps={{ paper: { sx: dialogPaperSx } }}
          >
            <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <WarningAmberIcon sx={{ color: "#f59e0b" }} />
              {dialogo.registros.length === 1
                ? "Eliminar registro"
                : `Eliminar ${dialogo.registros.length} registros`}
            </DialogTitle>
            <DialogContent>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
                Las automatizaciones dejarán de usar{" "}
                {dialogo.registros.length === 1 ? "este registro" : "estos registros"}. El
                borrado queda registrado y puede recuperarse desde la base de datos.
              </Typography>
              <Box
                component="ul"
                sx={{ m: 0, pl: 2.5, display: "flex", flexDirection: "column", gap: 0.5 }}
              >
                {dialogo.registros.slice(0, VISIBLES_AL_ELIMINAR).map((r) => (
                  <Typography component="li" variant="body2" key={r.id}>
                    {describirRegistro(r)}
                  </Typography>
                ))}
              </Box>
              {dialogo.registros.length > VISIBLES_AL_ELIMINAR && (
                <Typography variant="body2" sx={{ color: "text.secondary", mt: 1 }}>
                  y {dialogo.registros.length - VISIBLES_AL_ELIMINAR} más.
                </Typography>
              )}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
              <Button color="inherit" onClick={() => setDialogo(null)} disabled={eliminando}>
                Cancelar
              </Button>
              <Button
                variant="contained"
                color="error"
                onClick={() => confirmarEliminar(dialogo.registros)}
                disabled={eliminando}
                startIcon={
                  eliminando ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />
                }
              >
                {eliminando ? "Eliminando…" : "Eliminar"}
              </Button>
            </DialogActions>
          </Dialog>
        )}

        <Snackbar
          open={!!aviso}
          autoHideDuration={aviso?.tipo === "error" ? 6000 : 3500}
          onClose={(_, motivo) => motivo !== "clickaway" && setAviso(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        >
          {aviso ? (
            <Alert
              severity={aviso.tipo}
              variant="filled"
              onClose={() => setAviso(null)}
              sx={{ width: "100%" }}
            >
              {aviso.texto}
            </Alert>
          ) : undefined}
        </Snackbar>
      </Box>
    </ThemeProvider>
  );
}
