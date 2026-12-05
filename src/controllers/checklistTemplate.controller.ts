import { RequestHandler } from "express";
import * as ChecklistTemplateService from "../services/checklistTemplate.service";
import { createChecklistTemplateSchema, checklistTemplateIdSchema, addChecklistQuestionSchema, questionIdSchema, updateChecklistTemplateSchema, updateChecklistQuestionSchema } from "../validators/checklistTemplate.validator";
import { AppError } from "../errors/AppError";
import { hasAdminAccess } from "../utils/roles";

export const createTemplate: RequestHandler = async (req, res) => {
    // 🛡️ Proteção: ADMIN e SUPER_ADMIN criam templates
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    if (!hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem criar gabaritos de checklist.', 403);
    }
    const { tenantId } = req.user;

    const data = createChecklistTemplateSchema.parse(req.body);
    const newTemplate = await ChecklistTemplateService.createTemplate(data, tenantId);

    res.status(201).json({ success: true, data: newTemplate });
};

export const listTemplates: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const includeInactive = req.query.includeInactive === 'true';
    const templates = await ChecklistTemplateService.listAllTemplates(tenantId, includeInactive);
    res.json({ success: true, data: templates });
};

export const getTemplateById: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = checklistTemplateIdSchema.parse(req.params);
    const template = await ChecklistTemplateService.getTemplateById(id, tenantId);

    res.json({ success: true, data: template });
};

export const addQuestionToTemplate: RequestHandler = async (req, res) => {
    // 🛡️ Proteção: ADMIN e SUPER_ADMIN adicionam perguntas
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    if (!hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem adicionar perguntas ao gabarito.', 403);
    }
    const { tenantId } = req.user;

    const { id } = checklistTemplateIdSchema.parse(req.params);
    const data = addChecklistQuestionSchema.parse(req.body);

    const newQuestion = await ChecklistTemplateService.addQuestionToTemplate(id, tenantId, data);

    res.status(201).json({ success: true, data: newQuestion });
};

export const toggleTemplateStatus: RequestHandler = async (req, res) => {
    if (!req.user || !hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem desativar gabaritos.', 403);
    }
    const { tenantId } = req.user;

    const { id } = checklistTemplateIdSchema.parse(req.params);
    const updatedTemplate = await ChecklistTemplateService.toggleTemplateStatus(id, tenantId);

    res.json({ success: true, data: updatedTemplate });
};

export const deleteQuestion: RequestHandler = async (req, res) => {
    if (!req.user || !hasAdminAccess(req.user.role)) {
        throw new AppError('Acesso negado. Apenas administradores podem remover perguntas.', 403);
    }
    const { tenantId } = req.user;

    const { questionId } = questionIdSchema.parse(req.params);
    await ChecklistTemplateService.deleteQuestion(questionId, tenantId);

    res.json({ success: true, message: 'Pergunta removida com sucesso' });
};

export const updateTemplate: RequestHandler = async (req, res) => {
    if (!req.user || !hasAdminAccess(req.user.role)) throw new AppError('Acesso negado.', 403);
    const { tenantId } = req.user;

    const { id } = checklistTemplateIdSchema.parse(req.params);
    const data = updateChecklistTemplateSchema.parse(req.body);

    const updatedTemplate = await ChecklistTemplateService.updateTemplate(id, tenantId, data);
    res.json({ success: true, data: updatedTemplate });
};

export const updateQuestion: RequestHandler = async (req, res) => {
    if (!req.user || !hasAdminAccess(req.user.role)) throw new AppError('Acesso negado.', 403);
    const { tenantId } = req.user;

    const { questionId } = questionIdSchema.parse(req.params);
    const data = updateChecklistQuestionSchema.parse(req.body);

    const updatedQuestion = await ChecklistTemplateService.updateQuestion(questionId, tenantId, data);
    res.json({ success: true, data: updatedQuestion });
};