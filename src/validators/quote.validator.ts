import z from "zod";

const quoteItemSchema = z.object({
    type: z.enum(['PRODUCT', 'SERVICE'], {
        message: 'Tipo deve ser PRODUCT ou SERVICE',
    }),
    description: z.string().min(1, 'A descrição do item é obrigatória'),
    quantity: z.number().positive('A quantidade deve ser maior que zero'),
    unitPrice: z.number().nonnegative('O preço unitário não pode ser negativo'),
    partId: z.uuid('ID da peça inválido').optional().nullable(),
});

export const createQuoteSchema = z.object({
    dealId: z.uuid('ID da oportunidade inválido'),
    customerId: z.uuid('ID do cliente inválido'),
    validUntil: z.coerce.date().optional().nullable(),
    notes: z.string().optional(),
    status: z.enum(['DRAFT', 'SENT', 'APPROVED', 'REJECTED']).optional(),
    items: z.array(quoteItemSchema).default([]),
});

export const dealIdParamSchema = z.object({
    dealId: z.uuid('ID da oportunidade inválido'),
});

const emptyQueryToUndefined = (value: unknown) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

export const listQuotesQuerySchema = z.object({
    search: z.preprocess(emptyQueryToUndefined, z.string().trim().min(1).optional()),
    status: z.preprocess(
        emptyQueryToUndefined,
        z.enum(['DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'CONVERTED'], {
            message: 'Status deve ser DRAFT, SENT, APPROVED, REJECTED ou CONVERTED',
        }).optional(),
    ),
});

export const quoteIdSchema = z.object({
    id: z.uuid('ID do orçamento inválido'),
});

export const quoteItemParamsSchema = z.object({
    quoteId: z.uuid('ID do orçamento inválido'),
    itemId: z.uuid('ID do item inválido'),
});

const newEquipmentSchema = z.object({
    name: z.string().trim().min(1, 'O nome do equipamento é obrigatório'),
    brand: z.string().trim().min(1, 'A marca do equipamento é inválida').optional(),
    model: z.string().trim().min(1, 'O modelo do equipamento é inválido').optional(),
    serialNumber: z.string().trim().min(2, 'O número de série precisa ter pelo menos 2 caracteres').optional(),
});

export const convertQuoteSchema = z.object({
    equipmentId: z.uuid('ID do equipamento inválido').optional(),
    newEquipment: newEquipmentSchema.optional(),
    problemDescription: z.string().trim().min(1, 'A descrição do problema é inválida').optional(),
});

const isoDate = z.iso.date().transform((value) => new Date(`${value}T00:00:00.000Z`));
const isoDateTime = z.iso.datetime({ offset: true, local: true }).transform((value) => new Date(value));

export const updateQuoteSchema = z.object({
    validUntil: z.union([isoDate, isoDateTime, z.null()]).optional(),
    notes: z.string().nullable().optional(),
}).refine(
    (data) => data.validUntil !== undefined || data.notes !== undefined,
    { message: 'Informe ao menos um campo para atualizar' },
);

export const updateQuoteStatusSchema = z.object({
    status: z.enum(['DRAFT', 'SENT', 'APPROVED', 'REJECTED'], {
        message: 'Status deve ser DRAFT, SENT, APPROVED ou REJECTED',
    }),
});

export const createQuoteItemSchema = quoteItemSchema;

export const updateQuoteItemSchema = z.object({
    type: z.enum(['PRODUCT', 'SERVICE'], {
        message: 'Tipo deve ser PRODUCT ou SERVICE',
    }).optional(),
    description: z.string().min(1, 'A descrição do item é obrigatória').optional(),
    quantity: z.number().positive('A quantidade deve ser maior que zero').optional(),
    unitPrice: z.number().nonnegative('O preço unitário não pode ser negativo').optional(),
}).refine(
    (data) =>
        data.type !== undefined ||
        data.description !== undefined ||
        data.quantity !== undefined ||
        data.unitPrice !== undefined,
    { message: 'Informe ao menos um campo para atualizar' },
);
