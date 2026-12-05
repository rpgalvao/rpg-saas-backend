import { RequestHandler } from "express";
import * as EquipmentModelService from "../services/equipmentModel.service";
import { createEquipmentModelSchema, equipmentModelIdSchema } from "../validators/equipmentModel.validator";
import { AppError } from "../errors/AppError";
import { hasAdminAccess } from "../utils/roles";

export const createEquipmentModel: RequestHandler = async (req, res) => {
    // 🛡️ Proteção: ADMIN e SUPER_ADMIN podem criar modelos no catálogo
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    if (!hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem cadastrar novos equipamentos.', 403);
    }
    const { tenantId } = req.user;

    const data = createEquipmentModelSchema.parse(req.body);
    const newModel = await EquipmentModelService.createEquipmentModel(data, tenantId);

    res.status(201).json({ success: true, data: newModel });
};

export const listEquipmentModels: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    // Captura o query param ?includeInactive=true
    const includeInactive = req.query.includeInactive === 'true';
    const models = await EquipmentModelService.listAllEquipmentModels(tenantId, includeInactive);
    res.json({ success: true, data: models });
};

export const getEquipmentModelById: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = equipmentModelIdSchema.parse(req.params);
    const model = await EquipmentModelService.getEquipmentModelById(id, tenantId);
    res.json({ success: true, data: model });
};

export const toggleEquipmentModelStatus: RequestHandler = async (req, res) => {
    // 🛡️ Proteção: ADMIN e SUPER_ADMIN podem desativar/reativar modelos
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    if (!hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem alterar o status dos modelos.', 403);
    }
    const { tenantId } = req.user;

    const { id } = equipmentModelIdSchema.parse(req.params);
    const updatedModel = await EquipmentModelService.toggleEquipmentModelStatus(id, tenantId);

    res.json({ success: true, data: updatedModel });
};

export const updateEquipmentModel: RequestHandler = async (req, res) => {
    // 🛡️ Proteção: ADMIN e SUPER_ADMIN podem editar modelos
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    if (!hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem editar o nome dos modelos.', 403);
    }
    const { tenantId } = req.user;

    const { id } = equipmentModelIdSchema.parse(req.params);
    const data = createEquipmentModelSchema.parse(req.body);

    const updatedModel = await EquipmentModelService.updateEquipmentModel(id, tenantId, data);

    res.json({ success: true, data: updatedModel });
};