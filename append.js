const fs = require('fs');

const appendText = \`
import { z as _z } from 'zod';

export const createFinancialRecordSchema = _z.object({
  description: _z.string(),
  amount: _z.number(),
  type: _z.enum(['RECEITA', 'DESPESA']),
  date: _z.string(),
  status: _z.enum(['PENDENTE', 'PAGO', 'ATRASADO']),
  professionalId: _z.number().int().positive().optional().nullable(),
  patientId: _z.number().int().positive().optional().nullable(),
  contractId: _z.number().int().positive().optional().nullable(),
  serviceId: _z.number().int().positive().optional().nullable()
});

export const updateFinancialRecordSchema = createFinancialRecordSchema.partial();

export const updatePayableSchema = _z.object({
  status: _z.enum(['PREVISTO', 'PENDENTE', 'ELEGIVEL', 'PAGO', 'VENCIDO', 'CANCELADO', 'AJUSTADO', 'CONTESTADO']).optional(),
  amount: _z.number().optional(),
  notes: _z.string().optional().nullable()
});

export const syncPayableSchema = _z.object({
  professionalId: _z.number().int().positive(),
  sourceId: _z.number().int().positive(),
  sourceType: _z.enum(['SHIFT', 'SERVICE'])
});

export const processPaymentBatchSchema = _z.object({
  payableIds: _z.array(_z.number().int().positive()),
  paymentDate: _z.string(),
  notes: _z.string().optional().nullable()
});

export const updatePaymentSchema = _z.object({
  status: _z.enum(['PENDENTE', 'PAGO', 'ATRASADO']).optional(),
  amount: _z.number().optional(),
  paymentDate: _z.string().optional().nullable(),
  notes: _z.string().optional().nullable()
});

export const generatePaymentSchema = _z.object({
  patientId: _z.number().int().positive(),
  month: _z.string()
});

export const updatePricingConfigSchema = _z.object({
  feePercentage: _z.number().min(0).max(100),
  minimumFee: _z.number().min(0),
  baseRates: _z.any(),
  additions: _z.any()
});

export const calculatePricingSchema = _z.object({
  professionalType: _z.enum(['ENFERMEIRO', 'TECNICO_ENFERMAGEM', 'CUIDADOR']),
  durationHours: _z.number(),
  isOvernight: _z.boolean().optional(),
  isWeekend: _z.boolean().optional(),
  isHoliday: _z.boolean().optional(),
  patientCount: _z.number().optional()
});
\`;

fs.appendFileSync('src/lib/schemas.ts', appendText);
console.log('Schemas appended.');
