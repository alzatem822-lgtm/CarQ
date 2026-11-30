type Sentido = "ENTRADA" | "SALIDA";

/** Estabiliza la placa y reserva un solo movimiento por sentido y vehículo. */
export class CapturaContinua {
  private candidata: string | null = null;
  private coincidencias = 0;
  private ausencias = 0;
  private atendida: { placa: string; sentidos: Set<Sentido> } | null = null;

  observar(placa: string | null): void {
    if (!placa) {
      this.candidata = null;
      this.coincidencias = 0;
      if (++this.ausencias >= 2) this.atendida = null;
      return;
    }
    this.ausencias = 0;
    if (this.candidata === placa) this.coincidencias++;
    else {
      this.candidata = placa;
      this.coincidencias = 1;
    }
    // Una lectura aislada diferente no rearma un vehículo ya procesado.
    if (this.coincidencias >= 2 && this.atendida?.placa !== placa)
      this.atendida = { placa, sentidos: new Set() };
  }

  pendiente(placa: string, sentido: Sentido): boolean {
    return (
      this.candidata === placa &&
      this.coincidencias >= 2 &&
      this.atendida?.placa === placa &&
      !this.atendida.sentidos.has(sentido)
    );
  }

  atender(placa: string, sentido: Sentido): void {
    if (this.atendida?.placa !== placa)
      this.atendida = { placa, sentidos: new Set() };
    this.atendida.sentidos.add(sentido);
  }

  reiniciar(): void {
    this.candidata = null;
    this.coincidencias = 0;
    this.ausencias = 0;
    this.atendida = null;
  }
}
