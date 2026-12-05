import { randomUUID } from "node:crypto";
import { AppError } from "../errors/AppError";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "../libs/prisma";
import { PdfProvider } from "../providers/PdfProvider";
import { formatBRL } from "../utils/formatBRL";
import { buildTenantHeaderHtml, escapeHtml } from "../utils/tenantPdfHeader";

type QuoteItemInput = {
    type: 'PRODUCT' | 'SERVICE';
    description: string;
    quantity: number;
    unitPrice: number;
    partId?: string | null;
};

type ReservedItem = {
    partId: string | null;
    quantity: number;
};

const INSUFFICIENT_STOCK_MESSAGE = 'Estoque disponível insuficiente para reserva';

const linkedPartId = (item: { type: string; partId?: string | null }) => {
    if (item.partId && item.type !== 'PRODUCT') {
        throw new AppError('Peças do estoque só podem ser vinculadas a itens do tipo PRODUCT', 400);
    }

    if (item.type !== 'PRODUCT') return null;
    return item.partId ?? null;
};

const reservePartQuantity = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    partId: string,
    quantity: number,
) => {
    if (!Number.isInteger(quantity)) {
        throw new AppError('A quantidade reservada da peça deve ser um número inteiro', 400);
    }

    const part = await tx.part.findFirst({
        where: { id: partId, tenantId },
    });

    if (!part) {
        throw new AppError('Peça não encontrada', 404);
    }

    if (part.current_stock - part.reservedQuantity < quantity) {
        throw new AppError(INSUFFICIENT_STOCK_MESSAGE, 400);
    }

    const updated = await tx.part.updateMany({
        where: {
            id: part.id,
            tenantId,
            current_stock: part.current_stock,
            reservedQuantity: { lte: part.current_stock - quantity },
        },
        data: {
            reservedQuantity: { increment: quantity },
        },
    });

    if (updated.count !== 1) {
        throw new AppError(INSUFFICIENT_STOCK_MESSAGE, 400);
    }
};

const releasePartQuantity = async (
    tx: Prisma.TransactionClient,
    partId: string,
    quantity: number,
) => {
    if (!Number.isInteger(quantity)) {
        throw new AppError('A quantidade reservada da peça deve ser um número inteiro', 400);
    }

    await tx.part.update({
        where: { id: partId },
        data: {
            reservedQuantity: { decrement: quantity },
        },
    });
};

const assertQuoteNotConverted = async (quoteId: string) => {
    const serviceOrder = await prisma.serviceOrder.findFirst({
        where: { quoteId },
        select: { id: true },
    });

    if (serviceOrder) {
        throw new AppError('Orçamento já convertido em ordem de serviço', 409);
    }
};

export const releaseReservedParts = async (
    tx: Prisma.TransactionClient,
    items: ReservedItem[],
) => {
    for (const item of items) {
        if (!item.partId) continue;
        await releasePartQuantity(tx, item.partId, item.quantity);
    }
};

const reserveParts = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    items: ReservedItem[],
) => {
    for (const item of items) {
        if (!item.partId) continue;
        await reservePartQuantity(tx, tenantId, item.partId, item.quantity);
    }
};

const QUOTE_STATUSES = ['DRAFT', 'SENT', 'APPROVED', 'REJECTED'] as const;
type QuoteStatus = (typeof QUOTE_STATUSES)[number];

type UpdateQuoteItemData = {
    type?: QuoteItemInput['type'];
    description?: string;
    quantity?: number;
    unitPrice?: number;
};

const quoteResponseInclude = {
    items: true,
    customer: {
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            mobilePhone: true,
        },
    },
    deal: {
        select: {
            id: true,
            title: true,
            status: true,
            estimatedValue: true,
        },
    },
} satisfies Prisma.QuoteInclude;

const syncQuoteTotal = async (
    tx: Prisma.TransactionClient,
    quoteId: string,
    dealId: string,
    totalAmount: number,
) => {
    const updatedQuote = await tx.quote.update({
        where: { id: quoteId },
        data: { totalAmount },
        include: quoteResponseInclude,
    });

    await tx.deal.update({
        where: { id: dealId },
        data: { estimatedValue: totalAmount },
    });

    return {
        ...updatedQuote,
        deal: {
            ...updatedQuote.deal,
            estimatedValue: totalAmount,
        },
    };
};

type CreateQuoteData = {
    dealId: string;
    customerId: string;
    validUntil?: Date | null;
    notes?: string;
    status?: QuoteStatus;
    items?: QuoteItemInput[];
};

export const createQuote = async (tenantId: string, data: CreateQuoteData) => {
    const deal = await prisma.deal.findFirst({
        where: { id: data.dealId, tenantId },
    });

    if (!deal) {
        throw new AppError('Oportunidade não encontrada', 404);
    }

    const customer = await prisma.customer.findFirst({
        where: { id: data.customerId, tenantId, active: true },
    });

    if (!customer) {
        throw new AppError('Cliente não encontrado', 404);
    }

    const items = data.items ?? [];
    const status = data.status ?? 'DRAFT';
    const itemsWithTotals = items.map((item) => {
        const totalPrice = item.quantity * item.unitPrice;
        return {
            type: item.type,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice,
            partId: linkedPartId(item),
        };
    });

    const totalAmount = itemsWithTotals.reduce((sum, item) => sum + item.totalPrice, 0);

    return prisma.$transaction(async (tx) => {
        if (status !== 'REJECTED') {
            await reserveParts(tx, tenantId, itemsWithTotals);
        }

        const max = await tx.quote.aggregate({
            where: { tenantId },
            _max: { number: true },
        });
        const number = (max._max.number || 0) + 1;

        const quote = await tx.quote.create({
            data: {
                number,
                tenantId,
                dealId: data.dealId,
                customerId: data.customerId,
                validUntil: data.validUntil ?? null,
                notes: data.notes,
                status,
                totalAmount,
                items: {
                    create: itemsWithTotals,
                },
            },
            include: {
                items: true,
                customer: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        mobilePhone: true,
                    },
                },
                deal: {
                    select: {
                        id: true,
                        title: true,
                        status: true,
                        estimatedValue: true,
                    },
                },
            },
        });

        await tx.deal.update({
            where: { id: quote.dealId },
            data: { estimatedValue: totalAmount },
        });

        return {
            ...quote,
            deal: {
                ...quote.deal,
                estimatedValue: totalAmount,
            },
        };
    });
};

export const getQuotesByDeal = async (tenantId: string, dealId: string) => {
    const deal = await prisma.deal.findFirst({
        where: { id: dealId, tenantId },
    });

    if (!deal) {
        throw new AppError('Oportunidade não encontrada', 404);
    }

    return prisma.quote.findMany({
        where: { tenantId, dealId },
        include: {
            items: true,
            customer: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    phone: true,
                    mobilePhone: true,
                },
            },
        },
        orderBy: { id: 'desc' },
    });
};

const QUOTE_LIST_STATUSES = [...QUOTE_STATUSES, 'CONVERTED'] as const;

const isQuoteListStatus = (status: string): status is (typeof QUOTE_LIST_STATUSES)[number] =>
    (QUOTE_LIST_STATUSES as readonly string[]).includes(status);

export const listQuotes = async (
    tenantId: string,
    filters?: { search?: string; status?: string },
) => {
    const search = filters?.search?.trim();
    const status = filters?.status?.trim().toUpperCase();
    const where: Prisma.QuoteWhereInput = { tenantId };

    if (status) {
        if (!isQuoteListStatus(status)) {
            throw new AppError('Status de orçamento inválido', 400);
        }

        if (status === 'CONVERTED') {
            where.serviceOrder = { isNot: null };
        } else {
            where.status = status;
        }
    }

    if (search) {
        const orFilters: Prisma.QuoteWhereInput[] = [
            { customer: { name: { contains: search, mode: 'insensitive' } } },
            { deal: { title: { contains: search, mode: 'insensitive' } } },
        ];

        const quoteNumber = search.replace(/^#/, '').trim();
        if (/^\d+$/.test(quoteNumber)) {
            const number = Number(quoteNumber);
            if (Number.isSafeInteger(number)) {
                orFilters.push({ number });
            }
        }

        where.OR = orFilters;
    }

    return prisma.quote.findMany({
        where,
        orderBy: { number: 'desc' },
        include: {
            customer: {
                select: {
                    id: true,
                    name: true,
                    document: true,
                    phone: true,
                    mobilePhone: true,
                    email: true,
                },
            },
            deal: {
                select: {
                    id: true,
                    title: true,
                    status: true,
                },
            },
            items: true,
            serviceOrder: {
                select: {
                    id: true,
                    number: true,
                    status: true,
                },
            },
        },
    });
};

type UpdateQuoteData = {
    validUntil?: Date | null;
    notes?: string | null;
};

export const updateQuote = async (
    tenantId: string,
    quoteId: string,
    data: UpdateQuoteData,
) => {
    const quote = await prisma.quote.findFirst({
        where: { id: quoteId, tenantId },
        select: { id: true },
    });

    if (!quote) {
        throw new AppError('Orçamento não encontrado', 404);
    }

    return prisma.quote.update({
        where: { id: quoteId },
        data: {
            ...(data.validUntil !== undefined && { validUntil: data.validUntil }),
            ...(data.notes !== undefined && { notes: data.notes }),
        },
        include: quoteResponseInclude,
    });
};

export const updateQuoteStatus = async (
    tenantId: string,
    quoteId: string,
    status: QuoteStatus
) => {
    const quote = await prisma.quote.findFirst({
        where: { id: quoteId, tenantId },
    });

    if (!quote) {
        throw new AppError('Orçamento não encontrado', 404);
    }

    await assertQuoteNotConverted(quoteId);

    return prisma.$transaction(async (tx) => {
        const items = await tx.quoteItem.findMany({
            where: { quoteId },
            select: { partId: true, quantity: true },
        });

        if (quote.status !== 'REJECTED' && status === 'REJECTED') {
            await releaseReservedParts(tx, items);
        }

        if (quote.status === 'REJECTED' && status !== 'REJECTED') {
            await reserveParts(tx, tenantId, items);
        }

        return tx.quote.update({
            where: { id: quoteId },
            data: { status },
            include: {
                items: true,
                customer: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        mobilePhone: true,
                    },
                },
                deal: {
                    select: {
                        id: true,
                        title: true,
                        status: true,
                    },
                },
            },
        });
    });
};

export const addQuoteItem = async (
    tenantId: string,
    quoteId: string,
    item: QuoteItemInput
) => {
    const quote = await prisma.quote.findFirst({
        where: { id: quoteId, tenantId },
        include: { items: true },
    });

    if (!quote) {
        throw new AppError('Orçamento não encontrado', 404);
    }

    await assertQuoteNotConverted(quoteId);

    const totalPrice = item.quantity * item.unitPrice;
    const newTotalAmount = quote.totalAmount + totalPrice;
    const partId = linkedPartId(item);

    return prisma.$transaction(async (tx) => {
        if (partId && quote.status !== 'REJECTED') {
            await reservePartQuantity(tx, tenantId, partId, item.quantity);
        }

        await tx.quoteItem.create({
            data: {
                quoteId,
                type: item.type,
                description: item.description,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                totalPrice,
                partId,
            },
        });

        return syncQuoteTotal(tx, quoteId, quote.dealId, newTotalAmount);
    });
};

export const updateQuoteItem = async (
    tenantId: string,
    quoteId: string,
    itemId: string,
    data: UpdateQuoteItemData,
) => {
    const item = await prisma.quoteItem.findFirst({
        where: {
            id: itemId,
            quoteId,
            quote: { tenantId },
        },
        include: {
            quote: true,
        },
    });

    if (!item) {
        throw new AppError('Item do orçamento não encontrado', 404);
    }

    await assertQuoteNotConverted(quoteId);

    const quantity = data.quantity ?? item.quantity;
    const unitPrice = data.unitPrice ?? item.unitPrice;
    const totalPrice = quantity * unitPrice;
    const diff = quantity - item.quantity;

    return prisma.$transaction(async (tx) => {
        if (item.partId && item.quote.status !== 'REJECTED' && diff !== 0) {
            if (diff > 0) {
                await reservePartQuantity(tx, tenantId, item.partId, diff);
            } else {
                await releasePartQuantity(tx, item.partId, Math.abs(diff));
            }
        }

        await tx.quoteItem.update({
            where: { id: itemId },
            data: {
                type: data.type ?? item.type,
                description: data.description ?? item.description,
                quantity,
                unitPrice,
                totalPrice,
            },
        });

        const items = await tx.quoteItem.findMany({
            where: { quoteId },
        });
        const newTotalAmount = items.reduce((sum, current) => sum + current.totalPrice, 0);

        return syncQuoteTotal(tx, quoteId, item.quote.dealId, newTotalAmount);
    });
};

export const deleteQuoteItem = async (
    tenantId: string,
    quoteId: string,
    itemId: string,
) => {
    const item = await prisma.quoteItem.findFirst({
        where: {
            id: itemId,
            quoteId,
            quote: { tenantId },
        },
        include: {
            quote: true,
        },
    });

    if (!item) {
        throw new AppError('Item do orçamento não encontrado', 404);
    }

    await assertQuoteNotConverted(quoteId);

    return prisma.$transaction(async (tx) => {
        if (item.partId && item.quote.status !== 'REJECTED') {
            await releasePartQuantity(tx, item.partId, item.quantity);
        }

        await tx.quoteItem.delete({
            where: { id: itemId },
        });

        const items = await tx.quoteItem.findMany({
            where: { quoteId },
        });
        const newTotalAmount = items.reduce((sum, current) => sum + current.totalPrice, 0);

        return syncQuoteTotal(tx, quoteId, item.quote.dealId, newTotalAmount);
    });
};

export const deleteQuote = async (tenantId: string, quoteId: string) => {
    const quote = await prisma.quote.findFirst({
        where: { id: quoteId, tenantId },
    });

    if (!quote) {
        throw new AppError('Orçamento não encontrado', 404);
    }

    await assertQuoteNotConverted(quoteId);

    await prisma.$transaction(async (tx) => {
        if (quote.status !== 'REJECTED') {
            const items = await tx.quoteItem.findMany({
                where: { quoteId },
                select: { partId: true, quantity: true },
            });
            await releaseReservedParts(tx, items);
        }

        await tx.quoteItem.deleteMany({
            where: { quoteId },
        });

        await tx.quote.delete({
            where: { id: quoteId },
        });

        const deal = await tx.deal.findUnique({
            where: { id: quote.dealId },
            select: { estimatedValue: true },
        });

        if (!deal || deal.estimatedValue !== quote.totalAmount) {
            return;
        }

        const fallback = await tx.quote.findFirst({
            where: { tenantId, dealId: quote.dealId },
            orderBy: { id: 'desc' },
            select: { totalAmount: true },
        });

        await tx.deal.update({
            where: { id: quote.dealId },
            data: { estimatedValue: fallback?.totalAmount ?? 0 },
        });
    });
};

const DEFAULT_EQUIPMENT_NAME = 'Atendimento Geral / Sem Equipamento';

export type ConvertQuoteEquipmentInput = {
    name: string;
    brand?: string;
    model?: string;
    serialNumber?: string;
};

export type ConvertQuoteToServiceOrderInput = {
    equipmentId?: string;
    newEquipment?: ConvertQuoteEquipmentInput;
    problemDescription?: string;
};

const equipmentModelName = (input: ConvertQuoteEquipmentInput) => {
    const name = input.name.trim();
    const model = input.model?.trim();

    if (!model || model.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR')) {
        return name;
    }

    return `${name} ${model}`.trim();
};

const ensureEquipmentModel = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    name: string,
    brand?: string | null,
) => {
    const normalizedName = name.trim();
    const normalizedBrand = brand?.trim() || null;
    const existingModels = await tx.equipmentModel.findMany({
        where: { tenantId },
        select: { id: true, name: true, brand: true },
    });

    const existing = existingModels.find((model) =>
        model.name.toLowerCase() === normalizedName.toLowerCase()
        && (model.brand || '').toLowerCase() === (normalizedBrand || '').toLowerCase()
    );

    if (existing) return existing.id;

    const model = await tx.equipmentModel.create({
        data: {
            name: normalizedName,
            brand: normalizedBrand,
            tenantId,
        },
        select: { id: true },
    });

    return model.id;
};

const attachCustomerEquipment = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    customerId: string,
    input: { modelName: string; brand?: string | null; serialNumber: string },
) => {
    const serialNumber = input.serialNumber.trim().toUpperCase();
    const existing = await tx.equipment.findUnique({
        where: {
            serial_number_tenantId: {
                serial_number: serialNumber,
                tenantId,
            },
        },
        select: { id: true, customerId: true },
    });

    if (existing) {
        if (existing.customerId !== customerId) {
            throw new AppError('Número de série já cadastrado no sistema', 400);
        }

        await tx.equipment.update({
            where: { id: existing.id },
            data: { status: 'REPARO', customerId },
        });

        return existing.id;
    }

    const modelId = await ensureEquipmentModel(tx, tenantId, input.modelName, input.brand);
    const equipment = await tx.equipment.create({
        data: {
            serial_number: serialNumber,
            modelId,
            customerId,
            tenantId,
            status: 'REPARO',
        },
        select: { id: true },
    });

    return equipment.id;
};

const ensureDefaultEquipment = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    customerId: string,
) => {
    const existing = await tx.equipment.findFirst({
        where: {
            tenantId,
            customerId,
            active: true,
            model: { name: DEFAULT_EQUIPMENT_NAME },
        },
        select: { id: true },
    });

    if (existing) {
        await tx.equipment.update({
            where: { id: existing.id },
            data: { status: 'REPARO' },
        });

        return existing.id;
    }

    const serialNumber = `SEM-${customerId.replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    return attachCustomerEquipment(tx, tenantId, customerId, {
        modelName: DEFAULT_EQUIPMENT_NAME,
        serialNumber,
    });
};

type QuoteItemForOrder = {
    type: string;
    description: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    partId: string | null;
};

const toServiceOrderItem = (item: QuoteItemForOrder) => {
    if (item.type !== 'SERVICE' && item.partId) {
        if (!Number.isInteger(item.quantity)) {
            throw new AppError('A quantidade da peça no orçamento deve ser inteira para gerar a ordem de serviço', 400);
        }

        return {
            partId: item.partId,
            quantity: item.quantity,
            unit_price: item.unitPrice,
            description: item.description,
            itemType: item.type,
        };
    }

    const wholeQuantity = Number.isInteger(item.quantity);

    return {
        quantity: wholeQuantity ? item.quantity : 1,
        unit_price: wholeQuantity ? item.unitPrice : item.totalPrice,
        description: item.description,
        itemType: item.type,
    };
};

const presentReplacedPart = <T extends {
    description: string | null;
    itemType: string;
    part: { name: string; sku: string | null } | null;
}>(item: T) => ({
    ...item,
    part: item.part ?? {
        name: item.description?.trim() || (item.itemType === 'SERVICE' ? 'Serviço' : 'Item'),
        sku: item.itemType === 'SERVICE' ? 'SERVIÇO' : null,
    },
});

export const convertQuoteToServiceOrder = async (
    tenantId: string,
    quoteId: string,
    openedById: string,
    payload: ConvertQuoteToServiceOrderInput = {},
) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const quote = await tx.quote.findFirst({
                where: { id: quoteId, tenantId },
                include: {
                    items: true,
                    deal: { select: { id: true, title: true } },
                    serviceOrder: { select: { id: true } },
                },
            });

            if (!quote) {
                throw new AppError('Orçamento não encontrado', 404);
            }

            if (quote.status !== 'APPROVED') {
                throw new AppError('Apenas orçamentos aprovados podem ser convertidos em ordem de serviço', 400);
            }

            if (quote.serviceOrder) {
                throw new AppError('Este orçamento já foi convertido em ordem de serviço', 409);
            }

            let resolvedEquipmentId: string;

            if (payload.newEquipment) {
                const serialNumber = payload.newEquipment.serialNumber?.trim()
                    || `SN-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;

                resolvedEquipmentId = await attachCustomerEquipment(tx, tenantId, quote.customerId, {
                    modelName: equipmentModelName(payload.newEquipment),
                    brand: payload.newEquipment.brand,
                    serialNumber,
                });
            } else if (payload.equipmentId) {
                const equipment = await tx.equipment.findFirst({
                    where: { id: payload.equipmentId, tenantId },
                    select: { id: true, customerId: true },
                });

                if (!equipment) {
                    throw new AppError('Equipamento não consta na base de dados', 404);
                }

                if (equipment.customerId !== quote.customerId) {
                    throw new AppError('Esse equipamento não pertence a esse cliente', 403);
                }

                await tx.equipment.update({
                    where: { id: equipment.id },
                    data: { status: 'REPARO' },
                });

                resolvedEquipmentId = equipment.id;
            } else {
                resolvedEquipmentId = await ensureDefaultEquipment(tx, tenantId, quote.customerId);
            }

            const partLines = [];

            for (const item of quote.items) {
                const line = toServiceOrderItem(item);

                if (line.partId) {
                    const part = await tx.part.findFirst({
                        where: { id: line.partId, tenantId },
                        select: { id: true },
                    });

                    if (!part) {
                        throw new AppError('Peça não encontrada', 404);
                    }
                }

                partLines.push(line);
            }

            const lastOs = await tx.serviceOrder.findFirst({
                where: { tenantId },
                orderBy: { number: 'desc' },
                select: { number: true },
            });
            const nextNumber = lastOs ? lastOs.number + 1 : 1;

            const problemDescription = payload.problemDescription?.trim()
                || [quote.deal.title.trim(), quote.notes?.trim()]
                    .filter((value): value is string => Boolean(value))
                    .join('\n\n')
                || 'Ordem de serviço gerada a partir de orçamento';

            const serviceOrder = await tx.serviceOrder.create({
                data: {
                    number: nextNumber,
                    tenantId,
                    customerId: quote.customerId,
                    quoteId: quote.id,
                    equipmentId: resolvedEquipmentId,
                    openedById,
                    type: 'CORRETIVA',
                    problem_description: problemDescription,
                    ...(partLines.length > 0
                        ? { parts_replaced: { create: partLines } }
                        : {}),
                },
                include: {
                    equipment: {
                        include: {
                            model: {
                                select: { id: true, name: true, brand: true },
                            },
                        },
                    },
                    customer: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            phone: true,
                        },
                    },
                    parts_replaced: {
                        include: {
                            part: {
                                select: { id: true, name: true, sku: true },
                            },
                        },
                    },
                    quote: {
                        select: { id: true, status: true, totalAmount: true },
                    },
                },
            });

            await tx.deal.update({
                where: { id: quote.dealId },
                data: { status: 'WON', lostReason: null },
            });

            return {
                ...serviceOrder,
                parts_replaced: serviceOrder.parts_replaced.map(presentReplacedPart),
            };
        });
    } catch (error) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            const target = Array.isArray(error.meta?.target)
                ? error.meta.target.join(',')
                : String(error.meta?.target ?? '');

            if (target.includes('quoteId')) {
                throw new AppError('Este orçamento já foi convertido em ordem de serviço', 409);
            }

            if (target.includes('serial_number')) {
                throw new AppError('Número de série já cadastrado no sistema', 400);
            }

            if (target.includes('name') && target.includes('brand')) {
                throw new AppError('Já existe um modelo cadastrado com este nome e esta marca.', 409);
            }
        }

        throw error;
    }
};

const filledText = (value?: string | null) => {
    const text = value?.trim();
    return text ? text : null;
};

const formatDateBR = (date: Date) => {
    const day = String(date.getUTCDate()).padStart(2, '0');
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const year = String(date.getUTCFullYear());
    return `${day}/${month}/${year}`;
};

const formatQuantity = (value: unknown) => {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return '0';
    if (Number.isInteger(num)) return String(num);
    return num.toFixed(2).replace('.', ',');
};

const joinFilled = (parts: Array<string | null | undefined>, separator: string) =>
    parts
        .map((part) => part?.trim())
        .filter((part): part is string => Boolean(part))
        .join(separator);

const detailLine = (label: string, value?: string | null, full = false) => {
    const text = filledText(value);
    if (!text) return '';
    return `<p class="${full ? 'full' : ''}"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(text)}</p>`;
};

const formatQuoteNumber = (number: number) => `#${String(number).padStart(4, '0')}`;

const buildQuoteHtml = (quote: {
    number: number;
    validUntil: Date | null;
    totalAmount: number;
    notes: string | null;
    tenant: {
        name: string;
        tradeName: string | null;
        cnpj: string | null;
        phone: string | null;
        email: string | null;
        address: string | null;
        logo_url: string | null;
    };
    customer: {
        name: string;
        document: string | null;
        phone: string | null;
        mobilePhone: string | null;
        email: string | null;
        address: string | null;
        number: string | null;
        complement: string | null;
        neighborhood: string | null;
        city: string | null;
        state: string | null;
        zipcode: string | null;
    };
    deal: { title: string } | null;
    items: Array<{
        type: string;
        description: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
    }>;
}) => {
    const title = filledText(quote.deal?.title) || 'Orçamento';
    const quoteNumber = formatQuoteNumber(quote.number);
    const validity = quote.validUntil
        ? `<p class="validity">Validade: ${formatDateBR(quote.validUntil)}</p>`
        : '';

    const address = joinFilled([
        joinFilled([quote.customer.address, quote.customer.number, quote.customer.complement], ', '),
        quote.customer.neighborhood,
        joinFilled([quote.customer.city, quote.customer.state], '/'),
        quote.customer.zipcode,
    ], ' - ');

    const customerDetails = [
        detailLine('Nome', quote.customer.name, true),
        detailLine('Documento', quote.customer.document),
        detailLine('Telefone', quote.customer.phone),
        detailLine('Celular', quote.customer.mobilePhone),
        detailLine('E-mail', quote.customer.email),
        detailLine('Endereço', address, true),
    ].join('');

    const itemTable = (sectionTitle: string, items: typeof quote.items, footerLabel: string) => {
        if (items.length === 0) return '';

        const subtotal = items.reduce((sum, item) => sum + Number(item.totalPrice || 0), 0);
        const rows = items.map((item) => `
            <tr>
                <td>${escapeHtml(item.description)}</td>
                <td class="center">${formatQuantity(item.quantity)}</td>
                <td class="right">${formatBRL(item.unitPrice)}</td>
                <td class="right">${formatBRL(item.totalPrice)}</td>
            </tr>
        `).join('');

        return `
            <div class="section-title">${sectionTitle}</div>
            <table>
                <thead>
                    <tr>
                        <th>Descrição</th>
                        <th style="width: 10%;" class="center">Qtd</th>
                        <th style="width: 16%;" class="right">Valor Unit.</th>
                        <th style="width: 16%;" class="right">Subtotal</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                    <tr class="subtotal">
                        <td colspan="3">${footerLabel}</td>
                        <td class="right">${formatBRL(subtotal)}</td>
                    </tr>
                </tbody>
            </table>
        `;
    };

    const productItems = quote.items.filter((item) => item.type === 'PRODUCT');
    const serviceItems = quote.items.filter((item) => item.type === 'SERVICE');
    const itemSections = [
        itemTable('PEÇAS / MATERIAIS', productItems, 'Subtotal de Peças'),
        itemTable('SERVIÇOS / MÃO DE OBRA', serviceItems, 'Subtotal de Serviços'),
    ].join('');
    const itemsHtml = itemSections || `<p class="empty">Nenhum item neste orçamento.</p>`;

    const notesText = filledText(quote.notes);
    const notes = notesText
        ? `<div class="section-title">OBSERVAÇÕES</div><div class="text-box notes">${escapeHtml(notesText)}</div>`
        : '';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8" />
    <title>Orçamento - ${escapeHtml(title)}</title>
    <style>
        body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #333; margin: 0; padding: 16px; }
        .header { display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 2px solid #225378; padding-bottom: 8px; margin-bottom: 16px; }
        .header-brand { display: flex; align-items: center; gap: 12px; }
        .header-title h2 { color: #225378; margin: 0; font-size: 16px; font-weight: 700; }
        .header-info { text-align: right; font-size: 10px; color: #475569; line-height: 1.45; }
        .quote-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 14px; }
        .kicker { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #3796af; margin-bottom: 4px; }
        h1 { margin: 0; font-size: 18px; color: #225378; }
        .quote-top-side { text-align: right; }
        .quote-number { font-size: 18px; font-weight: 700; color: #225378; }
        .validity { margin: 8px 0 0; font-size: 11px; color: #475569; }
        .section-title { background-color: #3796af; color: #f5f5f5; font-weight: 600; padding: 4px 6px; font-size: 11px; border: 1px solid #3796af; margin-top: 12px; border-radius: 4px 4px 0 0; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; border: 1px solid #70808f; border-top: none; padding: 8px 10px; margin-bottom: 8px; border-radius: 0 0 4px 4px; }
        .info-grid p { margin: 0; }
        .info-grid .full { grid-column: 1 / -1; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
        th, td { border: 1px solid #70808f; padding: 5px 6px; vertical-align: top; }
        th { background: #f8fafc; text-align: left; font-size: 11px; }
        td { font-size: 11px; }
        .center { text-align: center; }
        .right { text-align: right; white-space: nowrap; }
        .subtotal td { background: #f8fafc; font-weight: 700; }
        .empty { text-align: center; font-style: italic; color: #64748b; }
        .text-box { border: 1px solid #70808f; border-top: none; padding: 8px 10px; border-radius: 0 0 4px 4px; margin-bottom: 8px; }
        .notes { white-space: pre-wrap; }
        .total-box { margin-top: 16px; margin-left: auto; width: 260px; background: #225378; color: #fff; border-radius: 6px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; page-break-inside: avoid; }
        .approval { margin-top: 28px; page-break-inside: avoid; break-inside: avoid; }
        .approval-body { border: 1px solid #70808f; border-top: none; border-radius: 0 0 4px 4px; padding: 14px 16px 18px; }
        .approval-text { margin: 0 0 22px; font-size: 11px; line-height: 1.55; font-style: italic; color: #334155; }
        .signature-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 26px 32px; }
        .signature-line { border-bottom: 1px solid #334155; height: 36px; margin-bottom: 6px; }
        .signature-field span { display: block; font-size: 10px; font-weight: 700; letter-spacing: 0.02em; color: #225378; }
        .signature-date { margin: 0; align-self: end; padding-bottom: 2px; font-size: 12px; color: #225378; font-weight: 700; letter-spacing: 0.03em; }
        .total-box span { font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
        .total-box strong { font-size: 16px; }
    </style>
</head>
<body>
    ${buildTenantHeaderHtml(quote.tenant)}
    <div class="quote-top">
        <div>
            <div class="kicker">Orçamento</div>
            <h1>${escapeHtml(title)}</h1>
        </div>
        <div class="quote-top-side">
            <div class="quote-number">${escapeHtml(quoteNumber)}</div>
            ${validity}
        </div>
    </div>
    <div class="section-title">DADOS DO CLIENTE</div>
    <div class="info-grid">${customerDetails}</div>
    ${itemsHtml}
    ${notes}
    <div class="total-box">
        <span>Total</span>
        <strong>${formatBRL(quote.totalAmount)}</strong>
    </div>
    <section class="approval">
        <div class="section-title">APROVAÇÃO / ACEITE DA PROPOSTA</div>
        <div class="approval-body">
            <p class="approval-text">Autorizo a execução dos serviços e/ou fornecimento das peças descritas neste orçamento, concordando com os valores e condições apresentados.</p>
            <div class="signature-grid">
                <div class="signature-field">
                    <div class="signature-line"></div>
                    <span>Assinatura do Cliente / Responsável</span>
                </div>
                <div class="signature-field">
                    <div class="signature-line"></div>
                    <span>Nome Legível / Cargo</span>
                </div>
                <div class="signature-field">
                    <div class="signature-line"></div>
                    <span>CPF / Documento</span>
                </div>
                <p class="signature-date">Data de Aprovação: ____ / ____ / 20____</p>
            </div>
        </div>
    </section>
</body>
</html>`;
};

export const generateQuotePdf = async (tenantId: string, quoteId: string) => {
    const quote = await prisma.quote.findFirst({
        where: { id: quoteId, tenantId },
        include: {
            tenant: true,
            customer: true,
            deal: true,
            items: true,
        },
    });

    if (!quote) {
        throw new AppError('Orçamento não encontrado', 404);
    }

    const html = buildQuoteHtml(quote);
    const pdfProvider = new PdfProvider();
    const buffer = await pdfProvider.generatePdfBuffer(html);

    return {
        buffer,
        fileName: `orcamento-${String(quote.number).padStart(4, '0')}.pdf`,
    };
};
