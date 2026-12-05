import { RequestHandler } from "express";
import { AppError } from "../errors/AppError";
import * as QuoteService from "../services/quote.service";
import {
    convertQuoteSchema,
    createQuoteItemSchema,
    createQuoteSchema,
    dealIdParamSchema,
    listQuotesQuerySchema,
    quoteIdSchema,
    quoteItemParamsSchema,
    updateQuoteItemSchema,
    updateQuoteSchema,
    updateQuoteStatusSchema,
} from "../validators/quote.validator";

export const createQuote: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const data = createQuoteSchema.parse(req.body);
    const quote = await QuoteService.createQuote(tenantId, data);
    res.status(201).json({ success: true, data: quote });
};

export const listQuotes: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const filters = listQuotesQuerySchema.parse(req.query);
    const quotes = await QuoteService.listQuotes(tenantId, filters);
    res.json({ success: true, data: quotes });
};

export const getQuotesByDeal: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { dealId } = dealIdParamSchema.parse(req.params);
    const quotes = await QuoteService.getQuotesByDeal(tenantId, dealId);
    res.json({ success: true, data: quotes });
};

export const getQuotePdf: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    const { buffer, fileName } = await QuoteService.generateQuotePdf(tenantId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.send(buffer);
};

export const updateQuote: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    const data = updateQuoteSchema.parse(req.body);
    const quote = await QuoteService.updateQuote(tenantId, id, data);
    res.json({ success: true, data: quote });
};

export const updateQuoteStatus: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    const { status } = updateQuoteStatusSchema.parse(req.body);
    const quote = await QuoteService.updateQuoteStatus(tenantId, id, status);
    res.json({ success: true, data: quote });
};

export const convertQuoteToServiceOrder: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId, id: openedById } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    const payload = convertQuoteSchema.parse(req.body ?? {});
    const serviceOrder = await QuoteService.convertQuoteToServiceOrder(
        tenantId,
        id,
        openedById,
        payload,
    );
    res.status(201).json({ success: true, data: serviceOrder });
};

export const addQuoteItem: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    const item = createQuoteItemSchema.parse(req.body);
    const quote = await QuoteService.addQuoteItem(tenantId, id, item);
    res.status(201).json({ success: true, data: quote });
};

export const updateQuoteItem: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { quoteId, itemId } = quoteItemParamsSchema.parse(req.params);
    const data = updateQuoteItemSchema.parse(req.body);
    const quote = await QuoteService.updateQuoteItem(tenantId, quoteId, itemId, data);
    res.json({ success: true, data: quote });
};

export const deleteQuoteItem: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { quoteId, itemId } = quoteItemParamsSchema.parse(req.params);
    const quote = await QuoteService.deleteQuoteItem(tenantId, quoteId, itemId);
    res.json({ success: true, data: quote });
};

export const deleteQuote: RequestHandler = async (req, res) => {
    if (!req.user) throw new AppError('Usuário não autenticado', 401);
    const { tenantId } = req.user;

    const { id } = quoteIdSchema.parse(req.params);
    await QuoteService.deleteQuote(tenantId, id);
    res.json({ success: true, message: 'Orçamento excluído com sucesso' });
};
