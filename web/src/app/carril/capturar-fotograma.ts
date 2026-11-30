export async function capturarFotograma(visor: HTMLVideoElement): Promise<Blob> {
  if (!visor.videoWidth || !visor.videoHeight)
    throw new Error("Fotograma no disponible");
  const lienzo = document.createElement("canvas");
  const escala = Math.min(
    1,
    1280 / Math.max(visor.videoWidth, visor.videoHeight),
  );
  lienzo.width = Math.round(visor.videoWidth * escala);
  lienzo.height = Math.round(visor.videoHeight * escala);
  const contexto = lienzo.getContext("2d");
  if (!contexto) throw new Error("No se pudo capturar");
  contexto.drawImage(visor, 0, 0, lienzo.width, lienzo.height);
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(
      (blob) => {
        if (blob) resolver(blob);
        else rechazar(new Error("Captura vacía"));
      },
      "image/jpeg",
      0.85,
    );
  });
}
