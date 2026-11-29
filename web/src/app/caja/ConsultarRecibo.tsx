import { useState, type FormEvent } from "react";
import { Alerta } from "@/componentes/interfaz/Alerta";
import { CampoFormulario } from "@/componentes/interfaz/CampoFormulario";
import { consultarPagoTarjeta, type ReciboTarjeta } from "@/lib/caja";
import { mensajeDeErrorApi } from "@/lib/mensaje-error-api";
import estilos from "./Caja.module.css";

const claveUltimoIntento = "carq:caja:ultima-referencia-tarjeta";

export function guardarReferenciaTarjeta(referencia: string) {
  try {
    sessionStorage.setItem(claveUltimoIntento, referencia);
  } catch {
    // La consulta por referencia sigue disponible si el navegador bloquea el almacenamiento.
  }
}

export function ConsultarRecibo({
  mostrarRecibo,
}: {
  mostrarRecibo: (recibo: ReciboTarjeta | null) => void;
}) {
  const [referencia, setReferencia] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (buscando) return;

    setBuscando(true);
    setError(null);
    mostrarRecibo(null);
    try {
      const resultado = await consultarPagoTarjeta(referencia.trim());
      if (resultado.recibo) mostrarRecibo(resultado.recibo);
      else setError(resultado.motivo ?? "El intento no tiene recibo.");
    } catch (error) {
      setError(mensajeDeErrorApi(error, "No pudimos recuperar el recibo."));
    } finally {
      setBuscando(false);
    }
  }

  return (
    <section
      className={`${estilos.panel} ${estilos.consultaRecibo}`}
      aria-labelledby="titulo-consulta-recibo"
    >
      <h2 id="titulo-consulta-recibo">Consultar recibo de tarjeta</h2>
      <form className={estilos.busqueda} onSubmit={consultar}>
        <CampoFormulario
          etiqueta="Referencia del recibo"
          name="referencia"
          placeholder="tarjeta-…"
          value={referencia}
          autoComplete="off"
          maxLength={44}
          required
          onChange={(evento) => setReferencia(evento.target.value)}
        />
        <button className="boton-secundario" type="submit" disabled={buscando}>
          {buscando ? "Consultando…" : "Consultar recibo"}
        </button>
      </form>
      <button
        type="button"
        className="boton-secundario"
        disabled={buscando}
        onClick={() => {
          try {
            const ultima = sessionStorage.getItem(claveUltimoIntento);
            if (ultima) {
              setReferencia(ultima);
              setError(null);
              return;
            }
          } catch {
            // El acceso al almacenamiento puede estar deshabilitado.
          }
          setError(
            "Esta pestaña no tiene un intento reciente. Ingresa la referencia manualmente.",
          );
        }}
      >
        Usar última referencia de esta pestaña
      </button>
      {error && <Alerta tono="peligro">{error}</Alerta>}
    </section>
  );
}
