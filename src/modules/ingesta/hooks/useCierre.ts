import { useCallback, useEffect, useRef, useState } from "react";
import apiClient from "../../../api/apiClient";

// Estados que puede reportar el DAG de Airflow + estados locales del flujo.
export type EstadoCierre =
  | "idle" // aún no se ha lanzado
  | "lanzando" // POST en curso, todavía no hay dag_run_id
  | "queued" // encolado en Airflow
  | "running" // ejecutándose
  | "success" // terminó OK
  | "failed" // terminó con error
  | "error"; // fallo de red / API (no del DAG)

export interface CierreParams {
  distribuidora: string; // cod de la distribuidora (p.ej. "GDO")
  aseguradora: string; // cod de la aseguradora (p.ej. "ALF")
  periodo: string; // año-mes (p.ej. "2026-05")
}

interface EjecutarResponse {
  dag_run_id: string;
}

interface EstadoResponse {
  estado: EstadoCierre;
}

const INTERVALO_POLLING_MS = 5000;
const ESTADOS_FINALES: EstadoCierre[] = ["success", "failed"];

// La corrida en curso se guarda por contexto para no perder el bloqueo del botón
// al recargar o cambiar de selección: cada ejecución envía correos reales.
const claveCorrida = (p: CierreParams) =>
  `xuma_cierre:${p.distribuidora}/${p.aseguradora}/${p.periodo}`;

const statusDe = (err: unknown): number | undefined =>
  (err as { response?: { status?: number } })?.response?.status;

const MENSAJE_SIN_PERMISO = "No tienes permiso para ejecutar cierres.";

function mensajeAlEjecutar(err: unknown): string {
  switch (statusDe(err)) {
    case 403:
      return MENSAJE_SIN_PERMISO;
    case 422:
      return "Esta combinación no está configurada para cierre.";
    case 502:
      return "Airflow no respondió o rechazó los datos. Verifica si el cierre se inició antes de reintentar.";
    case undefined:
      return "Se perdió la conexión. Verifica si el cierre se inició antes de reintentar.";
    default:
      return "No se pudo iniciar el cierre.";
  }
}

/**
 * Encapsula el disparo del DAG de cierres y el sondeo de su estado.
 *
 * - `ejecutar` lanza el cierre (POST) y arranca el polling cada 5s.
 * - `restaurar` retoma una corrida en curso del mismo contexto, si la hay.
 * - Un fallo temporal al consultar no detiene el sondeo ni libera el botón.
 * - El sondeo se cancela al terminar, al desmontar o al cambiar de contexto.
 */
export function useCierre() {
  const [estado, setEstado] = useState<EstadoCierre>("idle");
  const [dagRunId, setDagRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Cambia con cada contexto: descarta respuestas de una corrida anterior.
  const turnoRef = useRef(0);
  // Evita dos POST por doble clic antes de que se actualice el estado.
  const lanzandoRef = useRef(false);

  const cancelar = useCallback(() => {
    turnoRef.current += 1;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Limpieza al desmontar el componente.
  useEffect(() => cancelar, [cancelar]);

  const sondear = useCallback((runId: string, clave: string, turno: number) => {
    const consultar = async () => {
      try {
        const res = await apiClient.get<EstadoResponse>(
          `/cierres/estado/${runId}`
        );
        if (turno !== turnoRef.current) return;
        const nuevo = res.data.estado;
        setError(null);
        setEstado(nuevo);
        if (ESTADOS_FINALES.includes(nuevo)) {
          localStorage.removeItem(clave);
          return;
        }
      } catch (err) {
        if (turno !== turnoRef.current) return;
        const status = statusDe(err);
        if (status === 401) return; // apiClient ya cerró la sesión
        if (status === 403 || status === 404) {
          if (status === 404) localStorage.removeItem(clave);
          setEstado("error");
          setError(
            status === 404
              ? "No se encontró la corrida del cierre."
              : MENSAJE_SIN_PERMISO
          );
          return;
        }
        setError("No se pudo consultar el estado. Reintentando…");
      }
      timerRef.current = setTimeout(consultar, INTERVALO_POLLING_MS);
    };

    consultar();
  }, []);

  // Devuelve true si había una corrida en curso para ese contexto.
  const restaurar = useCallback(
    (params: CierreParams): boolean => {
      const clave = claveCorrida(params);
      const runId = localStorage.getItem(clave);
      if (!runId) return false;

      cancelar();
      setError(null);
      setDagRunId(runId);
      setEstado("queued");
      sondear(runId, clave, turnoRef.current);
      return true;
    },
    [cancelar, sondear]
  );

  const ejecutar = useCallback(
    async (params: CierreParams) => {
      if (lanzandoRef.current) return;
      // Otra pestaña (o un doble clic) pudo haber lanzado ya este mismo cierre.
      if (restaurar(params)) return;

      lanzandoRef.current = true;
      cancelar();
      const turno = turnoRef.current;
      setError(null);
      setDagRunId(null);
      setEstado("lanzando");

      try {
        const res = await apiClient.post<EjecutarResponse>(
          "/cierres/ejecutar",
          params
        );
        const runId = res.data.dag_run_id;
        // Se guarda aunque el usuario ya haya salido de la pantalla.
        const clave = claveCorrida(params);
        if (runId) localStorage.setItem(clave, runId);
        if (turno !== turnoRef.current) return;

        if (!runId) {
          setEstado("error");
          setError("La API no devolvió un identificador de ejecución.");
          return;
        }
        setDagRunId(runId);
        setEstado("queued");
        sondear(runId, clave, turno);
      } catch (err) {
        if (turno !== turnoRef.current) return;
        setEstado("error");
        setError(mensajeAlEjecutar(err));
      } finally {
        lanzandoRef.current = false;
      }
    },
    [cancelar, restaurar, sondear]
  );

  const reset = useCallback(() => {
    cancelar();
    setEstado("idle");
    setDagRunId(null);
    setError(null);
  }, [cancelar]);

  const enProceso =
    estado === "lanzando" || estado === "queued" || estado === "running";

  return { estado, dagRunId, error, enProceso, ejecutar, restaurar, reset };
}
