import { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { hasAdminAccess } from "../utils/roles";

export const adminMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    // 1. Puxamos o usuário que foi injetado pelo authMiddleware
    const user = req.user;

    // 2. Trava de segurança extra (caso alguém tente usar este middleware sem usar o auth antes)
    if (!user) {
        throw new AppError('Usuário não autenticado.', 401);
    }

    // 3. ADMIN e SUPER_ADMIN (dono do SaaS) compartilham o acesso administrativo
    if (!hasAdminAccess(user.role)) {
        throw new AppError('Acesso negado. Ação restrita a administradores.', 403);
    }

    // 4. Se for ADMIN ou SUPER_ADMIN, manda a requisição seguir em frente para o Controller
    next();
};