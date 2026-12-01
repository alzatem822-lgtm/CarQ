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
      <header className={estilos.reciboCabecera}>
        <div className={estilos.reciboMarca} aria-label="CarQ">
          <span className={estilos.reciboEmblema} aria-hidden="true">Q</span>
          <div>
            <span className={estilos.reciboLogotipo}>Car<span>Q</span></span>
            <span className={estilos.reciboLema}>Control con precisión.</span>
          </div>
        </div>
        <span className={estilos.reciboEstado}>Pago aprobado</span>
      </header>
      <div className={estilos.reciboTitulo}>
        <span className={estilos.reciboEtiqueta}>Comprobante de pago</span>
        <h2 id="titulo-recibo" ref={titulo} tabIndex={-1}>
          Recibo de pago simulado
        </h2>
        <p>Servicio de parqueadero</p>
      </div>
      <dl className={estilos.reciboDatos}>
        {campos.map(([etiqueta, valor]) => (
          <div key={etiqueta} className={etiqueta === "Referencia" ? estilos.reciboReferencia : undefined}>
            <dt>{etiqueta}</dt>
            <dd className={etiqueta === "Placa" ? estilos.reciboPlaca : undefined}>{valor}</dd>
          </div>
        ))}
      </dl>
      <div className={estilos.reciboTotal}>
        <div>
          <span>Total pagado</span>
          <small>Pago con tarjeta</small>
        </div>
        <p>{monedaCaja.format(recibo.monto)} <span>{recibo.moneda}</span></p>
      </div>
      <footer className={estilos.reciboPie}>
        <p>Gracias por tu visita.</p>
        <small>Pago simulado · Demostración de CarQ</small>
      </footer>
      <div className={`${estilos.acciones} ${estilos.reciboAcciones}`}>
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
