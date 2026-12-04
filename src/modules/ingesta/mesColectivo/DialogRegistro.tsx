import { useMemo, useState } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";

import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";

import { actualizarRegistro, crearRegistro } from "./api";
import type {
  Catalogos,
  DatosRegistro,
  OpcionCatalogo,
  RegistroMesColectivo,
} from "./types";
import { MESES, claveRegistro, describirRegistro, mensajeError } from "./utils";
import { useIsMobile } from "../../../shared/hooks/useIsMobile";
import { dialogPaperSx } from "./estilos";

const ANIO_MINIMO = 2005;

type Props = {
  registro: RegistroMesColectivo | null; // null = nuevo
  catalogos: Catalogos;
  registros: RegistroMesColectivo[];
  onClose: () => void;
  onGuardado: (registro: RegistroMesColectivo, esNuevo: boolean) => void;
};

const idTexto = (id?: number) => (id === undefined ? "" : String(id));

export function DialogRegistro({
  registro,
  catalogos,
  registros,
  onClose,
  onGuardado,
}: Props) {
  const isMobile = useIsMobile();
  const [anioInicial, mesInicial] = registro?.mes.split("-") ?? ["", ""];

  // Los selectores trabajan con el id como texto ("" = sin elegir).
  const [gasera, setGasera] = useState(idTexto(registro?.gaseraId));
  const [aseguradora, setAseguradora] = useState(idTexto(registro?.aseguradoraId));
  const [producto, setProducto] = useState(idTexto(registro?.productoId));
  const [colectivo, setColectivo] = useState(registro?.colectivo ?? "");
  const [anio, setAnio] = useState(anioInicial);
  const [mes, setMes] = useState(mesInicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const anios = useMemo(() => {
    const final = new Date().getFullYear() + 1;
    const inicio = Math.min(
      ANIO_MINIMO,
      ...registros.map((r) => Number(r.mes.slice(0, 4)))
    );
    return Array.from({ length: final - inicio + 1 }, (_, i) => String(final - i));
  }, [registros]);

  const datos: DatosRegistro = {
    gaseraId: Number(gasera),
    aseguradoraId: Number(aseguradora),
    productoId: Number(producto),
    colectivo: colectivo.trim(),
    mes: anio && mes ? `${anio}-${mes}` : "",
  };
  const completo =
    gasera !== "" && aseguradora !== "" && producto !== "" && datos.colectivo !== "" && datos.mes !== "";

  const duplicado = completo
    ? registros.find(
        (r) => r.id !== registro?.id && claveRegistro(r) === claveRegistro(datos)
      )
    : undefined;

  const sinCambios =
    !!registro &&
    (Object.keys(datos) as (keyof DatosRegistro)[]).every(
      (k) => datos[k] === registro[k]
    );

  const puedeGuardar = completo && !duplicado && !sinCambios && !guardando;

  const guardar = async () => {
    if (!puedeGuardar) return;
    setGuardando(true);
    setError(null);
    try {
      const guardado = registro
        ? await actualizarRegistro(registro.id, datos)
        : await crearRegistro(datos);
      onGuardado(guardado, !registro);
    } catch (e) {
      setError(mensajeError(e, "No se pudo guardar el registro. Intenta de nuevo."));
      setGuardando(false);
    }
  };

  const campo = (
    label: string,
    valor: string,
    setValor: (v: string) => void,
    opciones: { value: string; label: string }[]
  ) => (
    <TextField
      select
      size="small"
      label={label}
      value={valor}
      onChange={(e) => setValor(e.target.value)}
      fullWidth
      required
    >
      {opciones.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
  const aOpciones = (lista: string[]) => lista.map((v) => ({ value: v, label: v }));
  const deCatalogo = (lista: OpcionCatalogo[]) =>
    lista.map((o) => ({ value: String(o.id), label: o.nombre }));

  return (
    <Dialog
      open
      onClose={guardando ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      fullScreen={isMobile}
      slotProps={{ paper: { sx: dialogPaperSx } }}
    >
      <Box
        component="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          {registro ? (
            <EditOutlinedIcon sx={{ color: "primary.main" }} />
          ) : (
            <AddCircleOutlineIcon sx={{ color: "primary.main" }} />
          )}
          {registro ? "Modificar registro" : "Nuevo registro"}
        </DialogTitle>

        <DialogContent>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
              pt: 1,
            }}
          >
            {campo("Gasera", gasera, setGasera, deCatalogo(catalogos.gaseras))}
            {campo("Aseguradora", aseguradora, setAseguradora, deCatalogo(catalogos.aseguradoras))}
            <Box sx={{ gridColumn: { sm: "1 / -1" } }}>
              {campo("Producto", producto, setProducto, deCatalogo(catalogos.productos))}
            </Box>
            <Box sx={{ gridColumn: { sm: "1 / -1" } }}>
              <TextField
                size="small"
                label="Colectivo"
                value={colectivo}
                onChange={(e) => setColectivo(e.target.value)}
                helperText="Código del colectivo, por ejemplo 8007."
                fullWidth
                required
                autoFocus={!registro}
                slotProps={{ htmlInput: { maxLength: 50, inputMode: "numeric" } }}
              />
            </Box>
            {campo("Año", anio, setAnio, aOpciones(anios))}
            {campo(
              "Mes",
              mes,
              setMes,
              MESES.map((label, i) => ({ label, value: String(i + 1).padStart(2, "0") }))
            )}
          </Box>

          {duplicado && (
            <Alert severity="warning" variant="outlined" sx={{ mt: 2.5 }}>
              Ya existe este colectivo: {describirRegistro(duplicado)}. Modifica ese
              registro en lugar de crear otro.
            </Alert>
          )}
          {error && (
            <Alert severity="error" variant="outlined" sx={{ mt: 2.5 }}>
              {error}
            </Alert>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={onClose} disabled={guardando} color="inherit">
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={!puedeGuardar}
            startIcon={guardando ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {guardando
              ? "Guardando…"
              : registro
              ? "Guardar cambios"
              : "Agregar registro"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
