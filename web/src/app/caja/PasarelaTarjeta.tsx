import { useState } from "react";
import { monedaCaja, type CobroCaja, type TarjetaPrueba } from "@/lib/caja";
import estilos from "./Caja.module.css";

const tarjetas: { id: TarjetaPrueba; nombre: string }[] = [
  { id: "visa-aprobada", nombre: "Visa •••• 4242 — aprobada" },
  { id: "mastercard-aprobada", nombre: "Mastercard •••• 4444 — aprobada" },
  { id: "visa-rechazada", nombre: "Visa •••• 0002 — rechazada" },
];

export function PasarelaTarjeta({
  cobro,
  procesando,
  pagar,
}: {
  cobro: CobroCaja;
  procesando: boolean;
  pagar: (tarjeta: TarjetaPrueba) => Promise<void>;
}) {
  const [tarjeta, setTarjeta] = useState<TarjetaPrueba>("visa-aprobada");
  const [confirmando, setConfirmando] = useState(false);
  const elegida = tarjetas.find(({ id }) => id === tarjeta);

  return (
    <form
      className={estilos.pasarela}
      aria-labelledby="titulo-tarjeta"
      aria-busy={procesando}
      onSubmit={async (evento) => {
        evento.preventDefault();
        if (procesando) return;
        if (!confirmando) {
          setConfirmando(true);
          return;
        }
        await pagar(tarjeta);
        setConfirmando(false);
      }}
    >
      <h3 id="titulo-tarjeta">Pago con tarjeta de prueba</h3>
      <p className={estilos.estado}>
        Elige una tarjeta ficticia para simular el pago. Usa solo las opciones
        de prueba.
      </p>
      <p className={estilos.importe}>
        {monedaCaja.format(cobro.tarifaAplicada)} <span>COP</span>
      </p>
      {confirmando ? (
        <p role="status">
          Confirma el pago de {cobro.placa} con {elegida?.nombre}.
        </p>
      ) : (
        <label className={estilos.campoTarjeta}>
          Tarjeta de prueba
          <select
            value={tarjeta}
            onChange={(evento) =>
              setTarjeta(evento.target.value as TarjetaPrueba)
            }
            disabled={procesando}
          >
            {tarjetas.map(({ id, nombre }) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className={estilos.acciones}>
        <button type="submit" className="boton-primario" disabled={procesando}>
          {confirmando
            ? "Confirmar pago con tarjeta"
            : "Revisar pago con tarjeta"}
        </button>
        {confirmando && (
          <button
            type="button"
            className="boton-secundario"
            onClick={() => setConfirmando(false)}
            disabled={procesando}
          >
            Cambiar tarjeta
          </button>
        )}
      </div>
    </form>
  );
}
