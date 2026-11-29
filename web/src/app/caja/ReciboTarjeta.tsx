import { useEffect, useRef } from "react";
import { monedaCaja, type ReciboTarjeta as DatosRecibo } from "@/lib/caja";
import estilos from "./Caja.module.css";

const fechaRecibo = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/Bogota",
});

export function ReciboTarjeta({ recibo }: { recibo: DatosRecibo }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), [recibo.referencia]);
  const campos = [
    ["Placa", recibo.placa],
    ["Fecha", fechaRecibo.format(new Date(recibo.fecha))],
    ["Tarjeta", recibo.marca + " •••• " + recibo.ultimosCuatro],
    ["Autorización", recibo.autorizacion],
    ["Operador", recibo.operador],
    ["Referencia", recibo.referencia],
  ];

  return (
    <section className={estilos.recibo} aria-labelledby="titulo-recibo">
      <h2 id="titulo-recibo" ref={titulo} tabIndex={-1}>
        Recibo de pago simulado
      </h2>
      <p className={estilos.importe}>
        {monedaCaja.format(recibo.monto)} {recibo.moneda}
      </p>
      <p>Pago con tarjeta aprobado · Demostración de CarQ</p>
      <dl className={estilos.detalle}>
        {campos.map(([etiqueta, valor]) => (
          <div key={etiqueta}>
            <dt>{etiqueta}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
      <div className={estilos.acciones}>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => window.print()}
        >
          Imprimir o guardar en PDF
        </button>
      </div>
    </section>
  );
}
