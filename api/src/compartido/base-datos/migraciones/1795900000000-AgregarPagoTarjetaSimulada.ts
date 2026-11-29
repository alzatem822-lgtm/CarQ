import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AgregarPagoTarjetaSimulada1795900000000 implements MigrationInterface {
  name = 'AgregarPagoTarjetaSimulada1795900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE pago ADD COLUMN medio VARCHAR(24) NOT NULL DEFAULT 'EFECTIVO'
        CHECK (medio IN ('EFECTIVO', 'TARJETA_SIMULADA'));

      CREATE TABLE intento_pago_tarjeta (
        referencia VARCHAR(100) CONSTRAINT pk_intento_pago_tarjeta PRIMARY KEY,
        cobro_id INTEGER NOT NULL REFERENCES cobro(id),
        tarjeta_prueba VARCHAR(32) NOT NULL,
        estado VARCHAR(12) NOT NULL CHECK (estado IN ('APROBADO', 'RECHAZADO')),
        fecha TIMESTAMPTZ NOT NULL,
        autorizacion VARCHAR(32),
        motivo TEXT,
        CHECK (
          (estado = 'APROBADO' AND autorizacion IS NOT NULL AND motivo IS NULL)
          OR (estado = 'RECHAZADO' AND autorizacion IS NULL AND motivo IS NOT NULL)
        )
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE intento_pago_tarjeta;
      ALTER TABLE pago DROP COLUMN medio;
    `);
  }
}
