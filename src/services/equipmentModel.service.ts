import { AppError } from "../errors/AppError";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "../libs/prisma";

const DUPLICATE_EQUIPMENT_MODEL_MESSAGE = 'Já existe um modelo cadastrado com este nome e esta marca.';

const normalizeEquipmentModelInput = (data: { name: string; brand?: string | null }) => ({
    name: data.name.trim(),
    brand: data.brand?.trim() || null,
});

const assertUniqueEquipmentModel = async (
    tenantId: string,
    name: string,
    brand: string | null,
    excludeId?: string,
) => {
    const existingModels = await prisma.equipmentModel.findMany({
        where: {
            tenantId,
            ...(excludeId ? { id: { not: excludeId } } : {}),
        },
        select: { name: true, brand: true },
    });

    const normalizedName = name.toLowerCase();
    const normalizedBrand = (brand || '').toLowerCase();
    const duplicated = existingModels.some((existing) =>
        existing.name.toLowerCase() === normalizedName
        && (existing.brand || '').toLowerCase() === normalizedBrand
    );

    if (duplicated) {
        throw new AppError(DUPLICATE_EQUIPMENT_MODEL_MESSAGE, 409);
    }
};

const rethrowEquipmentModelConflict = (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(DUPLICATE_EQUIPMENT_MODEL_MESSAGE, 409);
    }

    throw error;
};

export const createEquipmentModel = async (data: { name: string; brand?: string; }, tenantId: string) => {
    const { name, brand } = normalizeEquipmentModelInput(data);
    await assertUniqueEquipmentModel(tenantId, name, brand);

    try {
        return await prisma.equipmentModel.create({
            data: {
                name,
                brand,
                tenantId
            }
        });
    } catch (error) {
        rethrowEquipmentModelConflict(error);
    }
};

export const listAllEquipmentModels = async (tenantId: string, includeInactive: boolean = false) => {
    const models = await prisma.equipmentModel.findMany({
        // Se includeInactive for true, não filtra por active. Se for false, traz só os ativos.
        where: {
            tenantId,
            ...(includeInactive ? {} : { active: true })
        },
        orderBy: { name: 'asc' }
    });
    return models;
};

export const getEquipmentModelById = async (id: string, tenantId: string) => {
    const model = await prisma.equipmentModel.findFirst({
        where: { id, tenantId, active: true }
    });

    if (!model) {
        throw new AppError('Modelo de equipamento não encontrado', 404);
    }

    return model;
};

export const toggleEquipmentModelStatus = async (id: string, tenantId: string) => {
    const model = await prisma.equipmentModel.findFirst({
        where: { id, tenantId }
    });

    if (!model) {
        throw new AppError('Modelo de equipamento não encontrado', 404);
    }

    const updatedModel = await prisma.equipmentModel.update({
        where: { id, tenantId },
        data: { active: !model.active } // Inverte o valor atual
    });

    return updatedModel;
};

export const updateEquipmentModel = async (id: string, tenantId: string, data: { name: string; brand?: string; }) => {
    const modelExists = await prisma.equipmentModel.findFirst({
        where: { id, tenantId }
    });

    if (!modelExists) {
        throw new AppError('Modelo de equipamento não encontrado', 404);
    }

    const { name, brand } = normalizeEquipmentModelInput(data);
    await assertUniqueEquipmentModel(tenantId, name, brand, id);

    try {
        return await prisma.equipmentModel.update({
            where: { id, tenantId },
            data: {
                name,
                brand
            }
        });
    } catch (error) {
        rethrowEquipmentModelConflict(error);
    }
};