import { createTheme } from "@mui/material/styles";
import type { SxProps, Theme } from "@mui/material/styles";
import { darkTheme } from "../../../shared/components/ui/DataGrid/theme";

// Tema oscuro de la app (con textos de la tabla en español) y el verde de Ingesta
// como color principal, igual que en Cierres de Distribuidora.
export const temaMesColectivo = createTheme(darkTheme, {
  palette: {
    primary: { main: "#00a72f", dark: "#008f27", contrastText: "#ffffff" },
  },
  components: {
    MuiButton: { styleOverrides: { root: { textTransform: "none", fontWeight: 600 } } },
  },
});

export const dialogPaperSx: SxProps<Theme> = {
  backgroundColor: "#151c27",
  backgroundImage: "none",
  border: "1px solid rgba(255,255,255,0.07)",
};

export const gridSx: SxProps<Theme> = {
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 2,
  bgcolor: "rgba(255,255,255,0.015)",
  fontSize: "13px",
  "& .MuiDataGrid-columnHeader": { bgcolor: "rgba(16,19,24,1)" },
  "& .MuiDataGrid-columnHeaderTitle": { fontWeight: 600 },
  "& .MuiDataGrid-cell": { borderColor: "rgba(255,255,255,0.05)" },
  "& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within": { outline: "none" },
  "& .MuiDataGrid-row:hover": { bgcolor: "rgba(255,255,255,0.03)" },
  "& .MuiDataGrid-footerContainer": { borderColor: "rgba(255,255,255,0.08)" },
};
