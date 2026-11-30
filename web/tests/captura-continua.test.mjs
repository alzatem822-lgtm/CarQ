import assert from "node:assert/strict";
import test from "node:test";
import { CapturaContinua } from "../src/lib/captura-continua.ts";

test("espera dos lecturas estables y no vuelve a procesar el vehículo atendido", () => {
  const captura = new CapturaContinua();
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), false);
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), true);
  captura.atender("ABC123", "ENTRADA");
  for (let i = 0; i < 10; i++) captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), false);
  assert.equal(captura.pendiente("ABC123", "SALIDA"), true);
  captura.atender("ABC123", "SALIDA");
  assert.equal(captura.pendiente("ABC123", "SALIDA"), false);
});

test("una lectura diferente aislada o una ausencia aislada no duplican el paso", () => {
  const captura = new CapturaContinua();
  captura.atender("ABC123", "ENTRADA");
  captura.observar("ABC128");
  assert.equal(captura.pendiente("ABC128", "ENTRADA"), false);
  captura.observar("ABC123");
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), false);
  captura.observar(null);
  captura.observar("ABC123");
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), false);
});

test("admite otro vehículo estable y rearma después de dos fotogramas sin placa", () => {
  const captura = new CapturaContinua();
  captura.atender("ABC123", "ENTRADA");
  captura.observar("XYZ987");
  captura.observar("XYZ987");
  assert.equal(captura.pendiente("XYZ987", "ENTRADA"), true);
  captura.atender("XYZ987", "ENTRADA");
  captura.observar(null);
  captura.observar(null);
  captura.observar("XYZ987");
  assert.equal(captura.pendiente("XYZ987", "ENTRADA"), false);
  captura.observar("XYZ987");
  assert.equal(captura.pendiente("XYZ987", "ENTRADA"), true);
});

test("una nueva llegada explícita rearma sin conservar la placa anterior", () => {
  const captura = new CapturaContinua();
  captura.atender("ABC123", "ENTRADA");
  captura.reiniciar();
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), false);
  captura.observar("ABC123");
  assert.equal(captura.pendiente("ABC123", "ENTRADA"), true);
});
